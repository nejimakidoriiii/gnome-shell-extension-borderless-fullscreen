module ownership
abstract sig Window {}
// REQ-012
sig Ordinary extends Window {}
sig Confirmed, Unknown extends Window {}
// REQ-011 REQ-014
one sig Extension { managed: lone Confirmed }
pred coexist { one Extension.managed and #Ordinary = 3 and some Unknown }
run coexist for exactly 6 Window expect 1
