FROM debian:bookworm-slim
COPY --chmod=0555 sesion /usr/local/bin/sesion
COPY dist/ /site/
RUN chmod -R a+rX /site
USER 65534:65534
ENTRYPOINT ["/usr/local/bin/sesion"]
