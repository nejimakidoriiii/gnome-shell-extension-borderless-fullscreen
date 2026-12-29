module panel {
  // A, B: 主画面の通常または最大化の foot。X: 対象外、none: 入力先なし。
  pure val terms = Set("A", "B")
  type Layout = { rect: int, grid: int, maximized: bool }
  pure val original = { rect: 1, grid: 1, maximized: true }
  pure val placed = { rect: 2, grid: 2, maximized: false }
  type State = {
    enabled: bool, pending: bool, registered: bool, opened: Set[str],
    targets: Set[str], focus: str, work: int, otherRect: int, layout: str -> Layout
  }
  var s: State
  var before: State
  var event: str
  var who: str

  pure val start = {
    enabled: true, pending: true, registered: true, opened: Set("A"),
    targets: Set("A"), focus: "A", work: 1, otherRect: 3,
    layout: Map("A" -> placed, "B" -> original)
  }
  action init = all { s' = start, before' = start, event' = "init", who' = "A" }

  // REQ-005 REQ-010 REQ-012 REQ-028 REQ-029
  pure def enable(x: State): State = {
    val chosen = if (x.pending) x.opened else Set()
    x.with("enabled", true).with("registered", x.pending).with("targets", chosen)
      .with("layout", terms.mapBy(t => if (chosen.contains(t)) placed else x.layout.get(t)))
  }

  // REQ-011 REQ-012 REQ-029
  pure def launch(x: State, t: str): State = {
    val applyNow = x.enabled and x.registered
    x.with("opened", x.opened.union(Set(t)))
      .with("targets", if (applyNow) x.targets.union(Set(t)) else x.targets)
      .with("layout", x.layout.set(t, if (applyNow) placed else original))
  }

  // REQ-005 REQ-010 REQ-011 REQ-012 REQ-021 REQ-022 REQ-023 REQ-024 REQ-025
  // REQ-026 REQ-027 REQ-028 REQ-029 REQ-030 REQ-031
  action step = {
    nondet t = terms.oneOf()
    nondet f = Set("A", "B", "X", "none").oneOf()
    all {
      before' = s, who' = t,
      any {
        all { event' = "edit", s' = s.with("pending", not(s.pending)) },
        all { event' = "enable", s' = enable(s) },
        all { not(s.opened.contains(t)), event' = "launch", s' = launch(s, t) },
        all { not(terms.contains(f)) or s.opened.contains(f),
          event' = "focus", s' = s.with("focus", f) },
        all { s.targets.contains(t), event' = "manual",
          s' = s.with("targets", s.targets.exclude(Set(t))).with("layout", s.layout.set(t, original)) },
        all { s.opened.contains(t), event' = "close",
          s' = s.with("opened", s.opened.exclude(Set(t))).with("targets", s.targets.exclude(Set(t)))
            .with("focus", if (s.focus == t) "none" else s.focus) },
        all { event' = "stop", s' = s.with("enabled", false).with("targets", Set()) }
      }
    }
  }

  // REQ-021 REQ-026 REQ-027 REQ-030 非表示でない場合は標準
  val hidden = s.targets.contains(s.focus)

  // REQ-005 REQ-010 REQ-011 REQ-012 REQ-021 REQ-022 REQ-023 REQ-024 REQ-025
  // REQ-026 REQ-027 REQ-028 REQ-029 REQ-030 REQ-031
  val safe = and {
    s.work == 1,
    s.targets.subseteq(s.opened),
    s.targets.forall(t => s.layout.get(t) == placed),
    (not(s.enabled) or not(s.registered)) implies s.targets == Set(),
    hidden == (s.enabled and s.opened.contains(s.focus) and s.targets.contains(s.focus)),
    not(s.targets.contains(s.focus)) implies not(hidden),
    s.targets == Set() implies not(hidden),
    (event == "focus") implies and {
      s.work == before.work, s.layout == before.layout, s.otherRect == before.otherRect,
      s.targets == before.targets
    },
    (event == "enable") implies and {
      s.enabled, s.registered == before.pending,
      s.targets == (if (before.pending) before.opened else Set())
    },
    (event != "enable") implies and {
      s.registered == before.registered,
      not(before.enabled) implies not(s.enabled),
      before.opened.exclude(before.targets).intersect(s.targets) == Set()
    },
    (event == "edit") implies s.targets == before.targets,
    (event == "launch") implies and {
      not(before.opened.contains(who)),
      s.targets.contains(who) == (before.enabled and before.registered),
      s.focus == before.focus
    },
    (event == "manual") implies and {
      before.targets.contains(who), not(s.targets.contains(who)),
      s.layout.get(who) == original, s.targets == before.targets.exclude(Set(who))
    },
    (event == "close") implies and {
      before.opened.contains(who), not(s.opened.contains(who)),
      s.targets == before.targets.exclude(Set(who))
    },
    (event == "stop") implies and {
      not(s.enabled), not(hidden), s.layout == before.layout
    }
  }
}
