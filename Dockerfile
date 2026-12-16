FROM debian:13-slim
# Библиотеки для минимального образа. Серверы не устанавливаются как службы.
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    bash curl ca-certificates util-linux gzip coreutils findutils gawk sed grep \
    libmariadb3 libwrap0 libnuma1 libperl5.40 libsensors5 libudev1 libssl3t64 \
    libstdc++6 libtinfo6 zlib1g libtirpc3t64 libcap2 libcrypt1 libzstd1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 night
WORKDIR /home/night/project
COPY --chown=10001:10001 tests/ ./tests/
USER 10001:10001
ENV CACHE_DIR=/home/night/.cache REPORT_DIR=/home/night/results
RUN bash tests/debian13.sh --prepare-only
COPY --chown=10001:10001 bin/ ./bin/
COPY --chown=10001:10001 config/ ./config/
ENV MYSQL_BASE=/home/night/.cache/stand/usr \
    PATH=/home/night/.cache/stand/usr/bin:/home/night/.cache/stand/usr/sbin:/usr/sbin:/usr/bin:/sbin:/bin \
    LD_LIBRARY_PATH=/home/night/.cache/stand/usr/lib/x86_64-linux-gnu
CMD ["bash","tests/demo.sh"]
