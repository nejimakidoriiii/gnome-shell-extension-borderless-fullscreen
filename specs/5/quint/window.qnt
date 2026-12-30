module window {
  // id は新規起動の世代。画面がない期間は配置だけを待つ。
  type State = { phase: str, screen: str, id: int, enabled: bool, desk: bool }
  var now: State
  var before: State
  var event: str
  var pointer: str
  pure val empty = { phase: "Idle", screen: "Primary", id: 0, enabled: true, desk: false }
  action init = all { now' = empty, before' = empty, event' = "init", pointer' = "Primary" }

  // REQ-015 REQ-016 REQ-017 REQ-018 REQ-019 REQ-020 REQ-021 REQ-022 REQ-023 REQ-025 REQ-028 REQ-029 REQ-032 REQ-033 REQ-046 REQ-048 REQ-056 REQ-057 REQ-058 REQ-059 REQ-060
  action step = {
    nondet p = Set("Primary", "Secondary").oneOf()
    nondet e = Set("key","unknown","appear","fail","close","delay","blur","switch","disable","enable","lost","other","none","connect").oneOf()
    val s = now.phase
    val live = s != "Idle" and s != "Starting"
    val waiting = now.screen == "Waiting"
    all {
      before' = now, event' = e, pointer' = p,
      if (now.enabled) e != "enable" else e == "enable",
      if (waiting) e == "connect" else e != "connect",
      if (e == "key") now' = (
        if (s == "Idle") { ...now, phase: "Starting", screen: p, id: now.id + 1 }
        else if (s == "Focused") { ...now, phase: "Minimized" }
        else if (s == "Blurred") { ...now, phase: "Focused" }
        else if (s == "Minimized") { ...now, phase: "Focused", screen: p }
        else now)
      else if (e == "appear") all { s == "Starting", now' = { ...now, phase: "Focused" } }
      else if (e == "fail" or e == "close") all {
        if (e == "fail") s == "Starting" else live,
        now' = { ...now, phase: "Idle" }
      }
      else if (e == "blur") all { s == "Focused", now' = { ...now, phase: "Blurred" } }
      else if (e == "switch") now' = { ...now, desk: not(now.desk) }
      else if (e == "disable" or e == "enable") all { live, now' = { ...now, enabled: not(now.enabled) } }
      else if (e == "lost" or e == "connect" or e == "none") all {
        s != "Idle",
        now' = { ...now, screen: if (e == "none") "Waiting" else "Primary" }
      }
      else now' = now,
    }
  }

  val valid = now.id >= 0 and (now.phase != "Idle" implies now.id > 0)

  // 独立した前後比較。step のガードを検査式に流用しない。
  val transitions = all {
    (now.id != before.id) implies (before.phase == "Idle" and event == "key"),
    (event == "unknown" or event == "delay" or event == "other") implies (now == before),
    (event == "key" and before.phase == "Idle") implies
      (now.phase == "Starting" and now.id == before.id + 1 and now.screen == pointer),
    (event == "key" and before.phase == "Starting") implies (now == before),
    (event == "key" and before.phase == "Focused") implies (now.phase == "Minimized"),
    (event == "key" and before.phase == "Blurred") implies
      (now.phase == "Focused" and now.screen == before.screen),
    (event == "key" and before.phase == "Minimized") implies
      (now.phase == "Focused" and now.screen == pointer),
    (event == "appear") implies (before.phase == "Starting" and now.phase == "Focused" and before.screen == now.screen),
    (event == "fail" or event == "close") implies (now.phase == "Idle"),
    (event == "blur") implies (now.phase == "Blurred" and now.screen == before.screen),
    (event == "switch") implies (now.desk != before.desk and now.screen == before.screen and now.phase == before.phase),
    (event == "disable" or event == "enable") implies (now.phase == before.phase and now.enabled == (event == "enable")),
    (event == "none") implies (now.screen == "Waiting"),
    (event == "lost" or event == "connect") implies (now.screen == "Primary"),
    (Set("lost","none","connect").contains(event) and before.phase == "Minimized") implies (now.phase == "Minimized"),
  }
  val pressed = event == "key" and before.phase == "Minimized"
  val raised = event == "key" and before.phase == "Blurred"
  val repeated = event == "key" and before.phase == "Starting"
  val resumed = event == "enable"
  val attached = event == "connect"
}
