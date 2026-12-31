module scope

sig AppId {}
sig Window { ids: set AppId }
sig Launched, Confirmed, Target in Window {}
fun Dedicated: set Window { Launched & Confirmed }
fun Ordinary: set Window { Window - Dedicated }

// REQ-001: Enabled の断面。ID 一致は管理の根拠ではない。
fact managedOnly { Target = Dedicated }

pred sharedId {
  some d: Dedicated, o: Ordinary | some d.ids & o.ids and d in Target and o not in Target
}
pred missed { some Dedicated - Target }
pred leaked { some Ordinary & Target }
run sharedId for 3 but exactly 3 Window, exactly 2 AppId expect 1
run missed for 3 but exactly 3 Window, exactly 2 AppId expect 0
run leaked for 3 but exactly 3 Window, exactly 2 AppId expect 0
