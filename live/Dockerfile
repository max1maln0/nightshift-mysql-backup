FROM alt:p11 AS base
RUN sed -i '/i586/d' /etc/apt/sources.list.d/*.list && apt-get update
RUN apt-get -o Acquire::Retries=6 install -y MySQL-client MySQL-server net-snmp-clients net-snmp-snmpd net-snmp-snmptrapd python3-base && apt-get clean
FROM debian:13-slim AS tools
RUN apt-get update && apt-get install -y --no-install-recommends age
FROM base AS runtime
COPY --from=tools /usr/bin/age /usr/bin/age-keygen /usr/local/bin/
ENV PATH=/usr/local/bin:/usr/bin:/usr/sbin:/bin:/sbin:/usr/libexec:/usr/lib/mysql
RUN age --version && mysql --version && snmpget -V && python3 -c "import http.server, json, threading, secrets"
RUN useradd -u 10001 -m night && for d in control reports state history exchange identity vault; do mkdir /$d; touch /$d/.volume; chown -R 10001:10001 /$d; chmod 700 /$d; done
WORKDIR /app
COPY bin/ bin/
COPY config/databases.list config/snmpd.conf.in config/snmptrapd.conf.in config/
COPY tests/demo.sh tests/
COPY live/ live/
USER 10001:10001
ENTRYPOINT ["/bin/bash","/app/live/start.sh"]
