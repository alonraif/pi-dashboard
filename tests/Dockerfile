# A Debian or Ubuntu system with systemd that acts as a new computer.
ARG BASE=debian:13-slim
FROM $BASE
RUN apt-get update && apt-get install -y --no-install-recommends systemd systemd-sysv curl ca-certificates sudo procps && apt-get clean
CMD ["/sbin/init"]
