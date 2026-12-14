// Stand-in for a `claude -p` that prints its result and then stays alive (something it started keeps it running).
process.stdin.resume();
process.stdin.on("end", () => {
  console.log(JSON.stringify({ type: "system", subtype: "init", session_id: "s-1" }));
  console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "feito", num_turns: 3, session_id: "s-1" }));
  setInterval(() => {}, 1000);
});
