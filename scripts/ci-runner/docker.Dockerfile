# The jobs' own Docker, run by a user who is nobody on the server: see compose.yaml.
FROM docker:29-dind-rootless
USER root
RUN sed -i 's/^rootless:x:1000:1000:/rootless:x:20001:20001:/' /etc/passwd \
  && sed -i 's/^rootless:x:1000:/rootless:x:20001:/' /etc/group \
  && echo 'rootless:2000000:65536' | tee /etc/subuid > /etc/subgid \
  && mkdir -p /home/rootless/.local/share/docker && chown -R 20001:20001 /home/rootless
USER rootless
