// VM-ONLY test helper: a tiny localhost forward proxy that chains CONNECT
// requests to the Hatch egress proxy the way curl does (Node net over IPv6 +
// explicit Proxy-Authorization). Chromium's own CONNECT through the egress
// proxy fails in this VM (ERR_TUNNEL_CONNECTION_FAILED for every host);
// going through this local hop makes the real-browser test possible.
// NOT part of the shipped app. Credentials come from $https_proxy env only.
import net from "node:net";
import http from "node:http";

const EGRESS = new URL(process.env.https_proxy);
const EGRESS_HOST = "fd8b:4f84:7d32:99::1"; // IPv6 literal of hatch-egress-proxy
const EGRESS_PORT = Number(EGRESS.port || 3128);
const AUTH =
  "Basic " +
  Buffer.from(
    decodeURIComponent(EGRESS.username) + ":" + decodeURIComponent(EGRESS.password),
  ).toString("base64");

const server = http.createServer();
server.on("connect", (req, clientSocket, head) => {
  const sock = net.connect(EGRESS_PORT, EGRESS_HOST, () => {
    sock.write(
      `CONNECT ${req.url} HTTP/1.1\r\nHost: ${req.url}\r\nProxy-Authorization: ${AUTH}\r\nProxy-Connection: keep-alive\r\n\r\n`,
    );
    let buf = Buffer.alloc(0);
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const idx = buf.indexOf("\r\n\r\n");
      if (idx === -1) return;
      const header = buf.subarray(0, idx).toString();
      if (!header.includes(" 200")) {
        clientSocket.destroy();
        sock.destroy();
        return;
      }
      sock.off("data", onData);
      clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (buf.length > idx + 4) sock.write(buf.subarray(idx + 4));
      if (head.length) sock.write(head);
      sock.pipe(clientSocket);
      clientSocket.pipe(sock);
    };
    sock.on("data", onData);
  });
  sock.on("error", () => clientSocket.destroy());
  clientSocket.on("error", () => sock.destroy());
});
server.listen(18080, "127.0.0.1", () =>
  console.log("forward proxy listening on 127.0.0.1:18080"),
);
