module config {
  pure val files = Set("Valid", "Other", "Empty", "Invalid")
  var file: str
  var active: bool
  var ids: Set[str]
  var warning: bool
  var readNow: bool

  action start(initialFile: str): bool = all {
    file' = initialFile, active' = false, ids' = Set(),
    warning' = false, readNow' = false,
  }

  // REQ-003 REQ-004 REQ-013 REQ-014 REQ-015 REQ-016
  action enable = all {
    not(active), active' = true, file' = file, readNow' = true,
    ids' = if (file == "Valid") Set("foot")
           else if (file == "Other") Set("other") else Set(),
    warning' = (file == "Invalid"),
  }

  // REQ-003 REQ-004
  action edit(nextFile: str): bool = all {
    file' = nextFile, active' = active, ids' = ids,
    warning' = warning, readNow' = false,
  }

  action disable = all {
    active, active' = false, file' = file, ids' = Set(),
    warning' = false, readNow' = false,
  }

  // 実際の遷移直前の値を独立に記録する。
  var wasActive: bool
  var priorFile: str
  var priorIds: Set[str]
  var priorWarning: bool
  action init = {
    nondet initialFile = files.oneOf()
    all {
      start(initialFile), wasActive' = false, priorFile' = "Empty",
      priorIds' = Set(), priorWarning' = false,
    }
  }
  action step = {
    nondet choice = files.oneOf()
    all {
      any { enable, edit(choice), disable },
      wasActive' = active, priorFile' = file,
      priorIds' = ids, priorWarning' = warning,
    }
  }

  // REQ-003 REQ-004 REQ-013 REQ-014 REQ-015 REQ-016
  val snapshot = and {
    readNow == (active and not(wasActive)),
    (active and wasActive) implies (ids == priorIds and warning == priorWarning),
    (active and not(wasActive)) implies and {
      ids.contains("foot") == (priorFile == "Valid"),
      ids.contains("other") == (priorFile == "Other"),
      (priorFile == "Empty" or priorFile == "Invalid") implies ids == Set(),
      warning == (priorFile == "Invalid"),
    },
  }
}
