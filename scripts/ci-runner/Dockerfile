# What a job finds: GitHub's runner, Node for Playwright's own needs, the browser's libraries, and a Docker
# client. Nobody is root here, and there is no sudo, so what a job needs from the system is added here.
FROM ubuntu:24.04
RUN apt-get update -q \
  && DEBIAN_FRONTEND=noninteractive apt-get install -qy --no-install-recommends ca-certificates curl git jq unzip xz-utils \
  && rm -rf /var/lib/apt/lists/*
COPY --from=node:22-slim /usr/local/bin/node /usr/local/bin/node
COPY --from=node:22-slim /usr/local/lib/node_modules /usr/local/lib/node_modules
COPY --from=docker:29-cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker:29-cli /usr/local/libexec/docker/cli-plugins /usr/local/libexec/docker/cli-plugins
# The version is the one of @playwright/test in package-lock.json. A newer one may need new libraries.
RUN node /usr/local/lib/node_modules/npm/bin/npx-cli.js --yes playwright@1.63.0 install-deps chromium \
  && rm -rf /var/lib/apt/lists/* /root/.npm

# The runner updates itself after this first version.
ARG RUNNER=2.339.1
ARG RUNNER_SHA256_AMD64=54f810059f43463d2caf9d57fec2fc04fab8f57fd207c6d77be57ff7f07ba11f
ARG RUNNER_SHA256_ARM64=e281e58381a03c67a5f4387b0323ac57c879e24872a46e14570b1ef0690f49d0
ARG TARGETARCH
# Not 1000: that is a person on the server.
RUN useradd --uid 20001 --create-home --shell /bin/bash runner \
  && case "$TARGETARCH" in amd64) arch=x64 sum=$RUNNER_SHA256_AMD64 ;; arm64) arch=arm64 sum=$RUNNER_SHA256_ARM64 ;; esac \
  && curl --fail --silent --show-error --location --output /tmp/runner.tar.gz \
    "https://github.com/actions/runner/releases/download/v$RUNNER/actions-runner-linux-$arch-$RUNNER.tar.gz" \
  && echo "$sum  /tmp/runner.tar.gz" | sha256sum --check \
  && mkdir /home/runner/actions-runner && tar xzf /tmp/runner.tar.gz -C /home/runner/actions-runner \
  && rm /tmp/runner.tar.gz && /home/runner/actions-runner/bin/installdependencies.sh \
  && chown -R runner:runner /home/runner
COPY --chmod=755 clean-docker.sh /usr/local/bin/clean-docker.sh
ENV LANG=C.UTF-8 \
  ACTIONS_RUNNER_HOOK_JOB_STARTED=/usr/local/bin/clean-docker.sh \
  ACTIONS_RUNNER_HOOK_JOB_COMPLETED=/usr/local/bin/clean-docker.sh
USER runner
WORKDIR /home/runner/actions-runner
CMD ["./run.sh"]
