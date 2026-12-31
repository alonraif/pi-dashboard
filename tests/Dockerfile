# A Debian system with systemd that acts as a new Pi.
FROM debian:13-slim
RUN apt-get update && apt-get install -y --no-install-recommends systemd systemd-sysv curl ca-certificates sudo procps && apt-get clean
CMD ["/sbin/init"]
