module selection

sig App {}
one sig Foot, Client, Firefox extends App {}
sig Entry { name: one App }
sig Window { app: one App }
sig Primary, Normal, Maximized, Full, Left, Right in Window {}
fact Display { all w: Window | one m: (Normal + Maximized + Full + Left + Right) | m = w }
fact Exclusive {
  disj[Normal, Maximized, Full, Left, Right]
}

// REQ-001
fun defaults: set App { Foot }
// REQ-002 REQ-003 REQ-004
fun registered: set App { Entry.name }
// REQ-003 REQ-007 REQ-008 REQ-009
fun candidates: set Window { app.registered & Primary & (Normal + Maximized) }

run defaultFoot { registered = defaults and some candidates and candidates.app = Foot } for 3 expect 1
run missingDefault { Foot not in defaults } for 3 expect 0
run extraDefault { some defaults - Foot } for 3 expect 0
run twoNames { Foot + Client in candidates.app } for 3 expect 1
run emptyNames { no Entry and some Window and no candidates } for 3 expect 1
run emptyLeak { no Entry and some candidates } for 3 expect 0
run duplicates { Entry.name = Foot and some candidates } for 3 but exactly 2 Entry expect 1
run duplicateMismatch {
  Entry.name = Foot and candidates != (app.Foot & Primary & (Normal + Maximized))
} for 3 but exactly 2 Entry, exactly 3 Window expect 0
run foreignApp { some candidates.app - registered } for 3 expect 0
run secondary { some candidates - Primary } for 3 expect 0
run preserved { some candidates & (Full + Left + Right) } for 3 expect 0
run mixed {
  registered = Foot and Window.app = Foot and Window = Primary
  some Normal and some Maximized and some Full and some Left and some Right
  candidates = Normal + Maximized
} for 5 expect 1
