use axum::{Router, routing::get, middleware::{self,Next},extract::{Request,State},response::Response,http::{StatusCode,header}};
use jsonwebtoken::{decode,decode_header,jwk::JwkSet,Algorithm,DecodingKey,Validation};
use std::sync::Arc;
use tokio::sync::RwLock;
use tower_http::services::{ServeDir,ServeFile};

struct Auth { rules:Validation, keys:RwLock<Option<JwkSet>> }
async fn guard(State(auth):State<Arc<Auth>>,mut req:Request,next:Next)->Result<Response,StatusCode>{
 let denied=StatusCode::FORBIDDEN;
 let token=req.headers().get("cf-access-jwt-assertion").and_then(|v|v.to_str().ok()).ok_or(denied)?;
 let kid=decode_header(token).map_err(|_|denied)?.kid.ok_or(denied)?;
 {
 let keys=auth.keys.read().await;
 let jwk=keys.as_ref().and_then(|s|s.find(&kid)).ok_or(denied)?;
 let key=DecodingKey::from_jwk(jwk).map_err(|_|denied)?;
 let claims=decode::<serde_json::Value>(token,&key,&auth.rules).map_err(|_|denied)?.claims;
 req.extensions_mut().insert(claims["email"].as_str().unwrap_or("").to_string());
 if claims["email"].as_str().unwrap_or("").is_empty(){return Err(denied)}
 }
 let mut res=next.run(req).await;
 res.headers_mut().insert(header::CACHE_CONTROL,"private, no-store".parse().unwrap());
 res.headers_mut().insert(header::CONTENT_SECURITY_POLICY,"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'".parse().unwrap());
 Ok(res)
}
async fn action(axum::Extension(user):axum::Extension<String>,headers:axum::http::HeaderMap,axum::Json(body):axum::Json<serde_json::Value>)->Result<axum::Json<serde_json::Value>,StatusCode>{
 let origin=std::env::var("PUBLIC_ORIGIN").unwrap_or_default();
 if std::env::var("ALLOW_DELETE").as_deref()!=Ok("true") || !origin.starts_with("https://") || headers.get("origin").and_then(|v|v.to_str().ok())!=Some(origin.as_str()) || headers.get("x-sesion").and_then(|v|v.to_str().ok())!=Some("1"){return Err(StatusCode::FORBIDDEN)}
 let err=StatusCode::BAD_GATEWAY;
 let client=reqwest::Client::builder().unix_socket("/ipc/action.sock").no_proxy().timeout(std::time::Duration::from_secs(90)).build().map_err(|_|err)?;
 let response=client.post("http://localhost/action").json(&serde_json::json!({"user":user,"body":body})).send().await.map_err(|_|err)?;
 Ok(axum::Json(response.json().await.map_err(|_|err)?))
}
#[tokio::main]
async fn main(){
 let issuer=std::env::var("ISSUER").unwrap();
 let aud=std::env::var("AUD").unwrap();
 assert!(issuer.starts_with("https://")&&issuer.ends_with(".cloudflareaccess.com")&&!aud.is_empty());
 let mut rules=Validation::new(Algorithm::RS256);
 rules.set_required_spec_claims(&["aud","exp","iss"]);
 rules.set_issuer(&[issuer.clone()]);rules.set_audience(&[aud]);
 let auth=Arc::new(Auth{rules,keys:RwLock::new(None)});
 let state=auth.clone();
 tokio::spawn(async move{
 let client=reqwest::Client::builder().timeout(std::time::Duration::from_secs(10)).build().unwrap();
 loop{
 let keys=async {client.get(format!("{issuer}/cdn-cgi/access/certs")).send().await.ok()?.error_for_status().ok()?.json::<JwkSet>().await.ok()}.await;
 let pause=if keys.is_some(){1800}else{30};
 *state.keys.write().await=keys;
 tokio::time::sleep(std::time::Duration::from_secs(pause)).await;
 }
 });
 let app=Router::new().route("/action",axum::routing::post(action)).route_service("/catalog.json",ServeFile::new("/out/catalog.json"))
 .fallback_service(ServeDir::new("/site"))
 .layer(middleware::from_fn_with_state(auth.clone(),guard))
 .route("/health",get(move ||async move{if auth.keys.read().await.is_some() && std::fs::metadata("/out/catalog.json").and_then(|m|m.modified()).ok().and_then(|m|m.elapsed().ok()).is_some_and(|t|t.as_secs()<600){StatusCode::NO_CONTENT}else{StatusCode::SERVICE_UNAVAILABLE}}));
 axum::serve(tokio::net::TcpListener::bind("0.0.0.0:8080").await.unwrap(),app).await.unwrap()
}
