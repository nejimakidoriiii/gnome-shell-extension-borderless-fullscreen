module bounds
open ownership
// REQ-011
pred zero { no Extension.managed }
pred single { one Extension.managed }
pred multiple { some disj a,b: Window | a+b in Extension.managed }
// REQ-014
pred mistaken { some Extension.managed & (Ordinary + Unknown) }
// REQ-012
pred allOrdinary { Ordinary = Window }
pred noOrdinary { no Ordinary and one Extension.managed }
run zero for exactly 6 Window expect 1
run single for exactly 6 Window expect 1
run multiple for exactly 6 Window expect 0
run mistaken for exactly 6 Window expect 0
run allOrdinary for exactly 6 Window expect 1
run noOrdinary for exactly 6 Window expect 1
