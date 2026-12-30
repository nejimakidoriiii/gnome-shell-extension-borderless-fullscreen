module window {
  // One arbitrary Dedicated throughout a cycle; events are observed in order.
  var phase: str
  var isEnabled: bool
  var excluded: bool
  var event: str
  var changed: bool
  var before: str
  var wasEnabled: bool

  action init = all {
    phase' = "Starting", isEnabled' = true, excluded' = true,
    event' = "init", changed' = false, before' = "Starting", wasEnabled' = true,
  }

  pure def advance(p: str, e: str): str =
    if (e == "key") (if (p == "Focused") "Minimizing" else "Restoring")
    else if (e == "finish") (if (p == "Minimizing") "Minimized" else "Focused")
    else if (e == "switch") (if (p == "Focused") "Blurred" else "Focused")
    else p

  // REQ-002 REQ-005 REQ-006 REQ-007 REQ-011 REQ-012
  action step = {
    nondet e = Set("key", "finish", "switch", "toggle", "five", "observe").oneOf()
    val stable = Set("Focused", "Blurred", "Minimized").contains(phase)
    val active = if (e == "toggle") not(isEnabled) else isEnabled
    all {
      e == "key" implies (isEnabled and Set("Focused", "Minimized").contains(phase)),
      e == "finish" implies not(stable),
      e == "switch" implies Set("Focused", "Blurred").contains(phase),
      e == "toggle" implies stable,
      e == "five" implies phase == "Focused",
      before' = phase, wasEnabled' = isEnabled, event' = e,
      phase' = advance(phase, e), isEnabled' = active,
      excluded' = active,
      // A standard operation that would change the window is the control.
      changed' = (e == "five" and not(active)),
    }
  }

  // REQ-002 REQ-005 REQ-006
  val policy = (excluded == isEnabled) and
    (event == "toggle" implies (isEnabled != wasEnabled and phase == before))

  // REQ-007 REQ-005 REQ-006
  val controls = event == "five" implies
    (before == "Focused" and changed != wasEnabled and phase == before)

  // REQ-011 REQ-012
  val cycle = all {
    event == "key" implies (wasEnabled and
      ((before == "Focused" and phase == "Minimizing") or
       (before == "Minimized" and phase == "Restoring"))),
    (event == "finish" and before == "Minimizing") implies phase == "Minimized",
    (event == "finish" and before == "Restoring") implies phase == "Focused",
  }
  val safe = policy and controls and cycle
  val restored = event == "finish" and before == "Restoring"
  val blocked = event == "five" and isEnabled
  val resumed = event == "toggle" and isEnabled
  val blurred = phase == "Blurred"
}
