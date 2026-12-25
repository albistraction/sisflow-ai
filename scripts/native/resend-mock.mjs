import https from "node:https"; import fs from "node:fs";
https.createServer({ key: fs.readFileSync("/w/key.pem"), cert: fs.readFileSync("/w/cert.pem") }, (q, r) => {
  let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => {
    console.log("MAIL " + b);
    r.setHeader("Content-Type", "application/json"); r.end('{"id":"00000000-0000-0000-0000-000000000001"}');
  });
}).listen(443);
