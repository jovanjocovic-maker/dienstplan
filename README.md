# Jovans Dienstplaner

Plan dežurstava za anesteziju (FA/AA, Früh/Spät/Nacht, vikend/praznik, AZV, RTH).

## Kako se otvara

| Gde | Šta |
|---|---|
| Na poslu, bilo koji računar | https://jovanjocovic-maker.github.io/dienstplan/ |
| Bez interneta / iPad iz aplikacije Fajlovi | `dist/dienstplaner.html` – sve u jednom fajlu |

Aplikacija ne treba internet (Excel biblioteka je ugrađena). Internet treba samo za GitHub-Speicher.

Posle svake izmene u `css/`, `js/` ili `vendor/` napravi novi jedan-fajl:

```
python3 tools/build.py
```

## Gde je šta

```
index.html                 HTML struktura (kartice, forme, prozori)
css/style.css              Izgled (boje, raspored, štampa)
vendor/xlsx-js-style.min.js Excel biblioteka sa bojama (xlsx-js-style 1.2.0 = SheetJS 0.18.5, Apache-2.0)
vendor/pdf*.min.js         Čitanje PDF-a (PDF.js 2.16.105, Apache-2.0)

js/core/                   Osnova – koriste je svi ostali delovi
  config.js                Smene (sati), oznake, pravila (max. dana zaredom, max. noćnih, auto-zaključavanje)
  state.js                 Podaci aplikacije
  plans.js                 Planovi po mesecima, zaključani meseci
  employees-model.js       Radnici: stalni ID, važenje po mesecima, istorija procenta/uloge, čuvanje 2 godine
  holidays.js              Praznici (samo Sachsen)
  rth.js                   RTH: izlazak/zalazak sunca u Lajpcigu, sati
  dates.js                 Pomoćne funkcije za datume
  storage.js               Čuvanje u browseru, Rückgängig, Backup
  crypto.js                Šifrovanje (AES-256-GCM, ključ iz lozinke – PBKDF2)
  github-sync.js           GitHub-Speicher: šifrovana imena, sukob dva uređaja, zaključavanje

js/ui/ui.js                Poruke, prozori, promena meseca, štampa

js/features/               Kartice
  employees.js             Team: dodavanje / izmena / uklanjanje od meseca
  profile.js               Profil: prekovremeni (prenos), prosek 6 meseci, godišnji, želje
  wishes.js                Wünsche: dani ili period (od–do)
  rules.js                 Regeln: trajna pravila (nur/nicht erlaubt, važenje ab/bis, AZV)

js/algorithm/              Algoritam
  generate.js              150 simulacija, najbolja pobeđuje; mesec se pamti pri kliku
  fairness.js              Balans sati, pravednost 6 meseci, noćne po procentu
  simulate.js              Jedna simulacija (faze) + bodovanje
  constraints.js           Ko sme da radi kada: odmor, prelaz meseca, max. dana/noćnih

js/plan/                   Prikaz plana, ručna izmena (prozor sa upozorenjem pre upisa, oznake želja – rulecheck.js), statistika
js/export/excel.js         Excel export (boje, fiksirani redovi, list Statistik)
js/import/sp-expert.js     Import iz SP-Expert PDF-a: noviji izvoz zamenjuje stari, izveštaj promena (kodovi: `SP_CODE_MAP`)
js/main.js                 Start

tools/build.py             Pravi dist/dienstplaner.html
tests/                     Automatski testovi (vidi dole)
```

## Testovi

Jednom: `pip install playwright` i `python -m playwright install chromium`.

```
python3 tools/build.py
python3 tests/run_all.py            # svi testovi (~1,5 min)
python3 tests/run_all.py --stress   # + stres test algoritma (~5 min)
```

GitHub se u testovima simulira – ništa se ne šalje na internet.

## Pravila za izmene

- Jedna izmena = jedan fajl (ili što manje fajlova).
- Redosled `<script>` tagova u `index.html` je bitan: core → ui → features → algorithm → plan → export → main.
- Ključ u browseru `dienstplaner_v15` ne menjati – inače se gube sačuvani podaci.
- Posle izmene: `python3 tools/build.py` i `python3 tests/run_all.py`.

## Verzije

- **v15** – original, jedan fajl (commit `f2a7238`, grana `v15-original`)
- **v15.1** – isti kod, samo raspoređen u foldere. Ponašanje identično.
- **v15.2** – cela aplikacija na nemačkom (dugmad, poruke, komentari u kodu). Interni ključevi (Frueh, KEIN_Nacht…) ostali isti zbog sačuvanih podataka; prikazuju se preko `LABELS` u `js/core/config.js`. „Ferien“ → „Feiertage“.
- **v15.3** – praznici samo za Sachsen (§ 1 SächsSFG): dodat Reformationstag; izbačeni Hl. Drei Könige, Allerheiligen, Fronleichnam, Ostersonntag, Pfingstsonntag. Ispravljen Buß- und Bettag (bio pogrešan kad 23.11. pada u sredu, npr. 2033).
- **v15.4** – izmena profila radnika (✏️: ime, procenat, godišnji, uloga). Promena imena se prenosi u želje, pravila i plan. Čuvanje otpornije na greške + zahtev browseru da trajno čuva podatke.
- **v15.5** – „Datendatei“: svi podaci se automatski čuvaju u `Dienstplan_Daten.json` (npr. lični folder na mrežnom disku na poslu). Posle restarta browsera jedan klik „Weiter mit …“. Novije podatke (fajl ili browser) uvek pobeđuju.
- **v15.6** – skraćenice (Kürzel) – povučeno u v15.7.
- **v15.7** – bez skraćenica; svuda prava imena. Primer-tim u kodu bez pravih imena. (Anonimizacija za GitHub ide preko šifrovanja u sledećem koraku.)
- **v15.8** – GitHub-Speicher: podaci u privatnom repou `dienstplan-daten` (`daten.json`). Imena zamenjena sa M1, M2… i šifrovana lozinkom. Lozinka se nigde ne čuva. Token se čuva u browseru. Automatsko snimanje posle svake izmene.
- **v15.9** – ispravka: imena obrisanih radnika (u željama, planu, statistici) sada se takođe šifruju (X1, X2…). Sigurnosna provera prekida slanje ako bilo gde ostane čitljivo ime.
- **v16.0** – svaki mesec čuva svoj plan; promena meseca više ne briše plan. Pre ponovnog generisanja postojećeg plana pita za potvrdu. Promena imena važi za sve mesece. Šifrovanje obuhvata sve mesece.
- **v16.1** – svaki radnik ima stalni ID; ime je samo natpis (ispravka važi svuda). Novi radnik važi od izabranog meseca; brisanje od izabranog meseca (raniji meseci ostaju); procenat/uloga/godišnji važe od izabranog meseca. Čuvaju se tekuća i prethodna godina. GitHub format cloud-2 (stari se automatski prebacuje).
- **v16.2** – algoritam: Saalanästhesist ukinut (kartica, red u planu i Excelu, stari podaci obrisani). Mo–Fr 2 osobe u Früh (bar 1 Facharzt), vikend/praznik 1 dnevna. Brojač FD crven ako fali osoba. Ručno: Früh popunjava slobodno mesto.
- **v16.3** – noćna smena (radni dan) računa se 8 h umesto 10 h.
- **v16.4** – profil radnika (Team → klik na ime): prekovremeni sati se prenose iz prethodnog meseca i mogu ručno da se promene za svaki mesec; prosek smena 6 meseci; godišnji (pravo + resturlaub − uzeto); želje za sledeći mesec sa ✓/✗. U listi tima vidi se stanje sati.
- **v16.5** – algoritam gleda kraj prethodnog meseca: noćna poslednjeg dana → 1. slobodan (AZV), 2. samo Spät/AZV; noćna pretposlednjeg dana → 1. samo Spät/AZV; Spät poslednjeg dana → 1. bez Früh. Ručne izmene namerno bez ograničenja.
- **v16.6** – ispravke pravila odmora u algoritmu: nema Spät ako sutra već postoji Früh (iz želje); nema noćne ako posle nje već postoji dnevna smena ili noćna 2 dana kasnije; Spät na 2. dan posle noćne poštuje želje, trajna pravila i odmor. Stres test: 300 scenarija bez kršenja pravila.
- **v16.7** – najviše 6 radnih dana zaredom (algoritam, uključujući kraj prethodnog meseca; podešava se u config.js: MAX_CONSECUTIVE_WORKDAYS). Dva uređaja: izmene se više ne prepisuju bez pitanja – pri sukobu bira se „učitaj sa drugog uređaja“ ili „zadrži moje“; pri povratku u aplikaciju automatski se učitavaju izmene sa drugog uređaja.
- **v16.8** – plan se uvek pravi za mesec na kom je kliknuto „Generieren“; tokom pravljenja ◀ ▶ i „Generieren“ su zaključani; plan pamti svoj mesec. Ispravka: blok noćnih se ceo računa u pravilo „najviše 6 dana zaredom“.
- **v16.9** – Datendatei uklonjena. Excel biblioteka ugrađena, bez Google fontova – radi bez interneta.
- **v16.10** – trajno upozorenje kad browser ne može da čuva; kopija oštećenih podataka; najviše 3 noćne zaredom.
- **v16.11** – sa GitHub-om aplikacija počinje zaključana; auto-zaključavanje posle 15 min; otključavanje i bez interneta; „Dieses Gerät abmelden“.
- **v16.12** – algoritam: balans prekovremenih (±25 % mesečno), pravednost noćnih i vikenda kroz 6 meseci, granica noćnih po procentu.
- **v16.13** – RTH (helikopter): od 7:00 / izlaska sunca do zalaska (Lajpcig), ručna ispravka sati.
- **v16.14** – želje za period, zaključavanje meseca, Rückgängig (30 koraka), štampa/PDF.
- **v16.15** – testovi u repou (`tests/`), čišćenje koda, README.
- **v16.16** – import iz SP-Expert PDF-a (Wünsche → „Import aus SP-Expert“): imena kao u SP-Expertu, pregled pre preuzimanja, za sada samo U → Urlaub. PDF se čita samo u browseru.
- **v16.17** – SP-import: datum izvoza iz PDF-a; noviji izvoz je aktuelan (dodaje, menja i uklanja godišnje koji su nestali), stariji izvoz samo uz upozorenje; izveštaj „neu / geändert / entfällt“ ostaje vidljiv; titule (Dr. med.) se ignorišu; odsečena imena se prepoznaju po početku; upozorenje za zaključan mesec i za godišnji na dan sa smenom u planu. Test sa izmišljenim imenima (`tests/sp_import_test.py`).
- **v16.20** – želja „Frei (AZV)“ = minus sati (dan ostaje u cilju sati). Važi od prvog otključanog meseca (`data.freiMinusFrom`), zaključani meseci i prenos sati se ne menjaju. Rezervna grana pre ove nadogradnje: `backup-v16.19-pre-upgrade`.
- **v16.21** – zaključan mesec štiti i želje: unos/brisanje isključeni, period preskače zaključane mesece, uklanjanje radnika ne briše želje u zaključanim mesecima, SP-import preskače zaključane mesece.
- **v16.22** – trajna pravila: „Frei“ → „AZV“; vrsta „nur erlaubt“ / „nicht erlaubt“; važenje „gilt ab / bis“ (mesec); ✏️ izmena pravila; više pravila za isti dan moraju sva da dozvole smenu. Kad radnik ode iz tima, pravila važe do meseca pre odlaska (ne brišu se).
- **v16.23** – plan samo mesec po mesec: „Generieren“ radi samo ako su svi raniji meseci sa planom zaključani i najviše jedan mesec posle poslednjeg zaključanog. Posle Excel-exporta pitanje „Monat jetzt abschließen?“. Upozorenje pri „Freigeben“.
- **v16.24** – Excel sa bojama (xlsx-js-style): vikend/praznik sivo, Urlaub zeleno, noć plavo, AZV žuto, RTH narandžasto; ime i procenat u posebnim kolonama; fiksirano ime + zaglavlje; legenda; drugi list „Statistik“ (Soll, Ist, razlika, prenos, saldo, smene). Test: `tests/upgrade_test.py`.
- **v16.25** – nove vrste odsustva: **ZU** (Zusatzurlaub), **K** (Krank), **WB** (Weiterbildung), **RRTH** (Redundanz-RTH, slobodan dan). Taj dan nema smene ni AZV i ne ulazi u Soll (nema minus sati); godišnji se ne troši. Prikaz u planu i Excelu sa svojim kodom. SP-import preuzima ZU, K, WB, RRTH (pored U). Interno: ključ `d_ABW_id` u planu. Test: `tests/absence_test.py`.
- **v16.26** – SP-import preuzima i IMC smene kao želje: ICF/ICFH/ICFK → Früh, ICFL/ICFLH/ICFLK → Früh (vikend/praznik = dnevna smena), ICS → Spät, ICN → Nacht. HG se ignoriše. Želja „Früh“ na vikend/praznik sada daje dnevnu smenu (WE-Tag). Test: `tests/shift_wish_test.py`.
- **v16.27** – **NEF** (Notarzt, 16:00 dan ranije – 16:00, u SP-Expertu na dan završetka): tog dana bez smene; dan ranije Pon–Pet najviše Früh, vikend/praznik ništa; važi i preko granice meseca. NEF nije radno vreme; dan ostaje u Soll-u (minus sati, kao „NEF (FZA)“ u SP-Expertu) – menja se jednim prekidačem `NEF_MINUS_HOURS` u `js/core/config.js`. SP-import preuzima NEF i upozorava na konflikt sa postojećim planom. Test: `tests/nef_test.py`.
- **v16.28** – posle godišnjeg stres testa: (1) RTH na dan trajnog pravila „slobodno“ više ne dobija i AZV (RTH je bio nevidljiv u planu). (2) Vikend/praznici uz godišnji su slobodni (pre i/ili posle, i preko granice meseca, praznik se nadovezuje); poslednji radni dan pre takvog bloka samo Früh – samo za algoritam. (3) Pravednost: vikend-noći i dnevne smene vikendom ravnomernije po radnom vremenu; praznici + 24./31.12. se broje 12 meseci unazad. (4) Kartica Wünsche: upozorenja „knappe Tage“ (premalo ljudi) i „widersprüchliche Wünsche“ (npr. RTH dan pre NEF-a, smena na slobodnom vikendu uz godišnji, smena na danu trajnog pravila „slobodno“). Testovi: `tests/vacation_weekend_test.py`, godišnji stres `tests/year_stress.py [seed] [godina]` (u `run_all.py --stress`).
- **v16.29** – najviše **5 noćnih mesečno za sve** (bez obzira na procenat, `MAX_NIGHTS_PER_MONTH` u `config.js`). **Knapper Tag:** radnim danom se prvo popunjavaju Früh, Spät i otvorena noćna, a druga osoba u Früh tek na kraju; ako i dalje ostane otvoren Spät ili noćna, druga osoba iz Früh prelazi tamo (u Früh ostaje Facharzt). Test: `tests/pull_test.py`.
- **v16.30** – **Odsustvo upisano posle pravljenja plana** (K, Urlaub, ZU, WB, RRTH, NEF): osoba se tog dana automatski briše iz plana, smena ostaje prazna za ručno popunjavanje; nema minus sati. Važi i za SP-import; zaključani meseci se ne menjaju. **RTH:** početak 6:30, računa se 8 h; vikendom i praznikom 0 h (ručna izmena sati i dalje moguća). Test: `tests/late_absence_test.py`.
- **v16.31** – ispravljeno pravilo odmora posle noćne: **dan posle noćne je noćna ili slobodno**, a **drugi dan posle noćne može biti bilo koja smena** (ranije samo Spät ili AZV). Uklonjena faza „Recovery Tag 2“. Godišnja simulacija: ~20 % manje praznih mesta. Želje i dalje ne probijaju pravila (ručna izmena moguća).
- **v16.32** – broj verzije u zaglavlju aplikacije (`APP_VERSION` u `js/core/config.js`). Svi CSS/JS fajlovi se učitavaju sa `?v=verzija`, pa browser (i Safari na iPadu) posle izmene sigurno uzima nove fajlove. `tools/build.py` sam prepisuje verziju u `index.html` – pri novoj verziji menja se samo `APP_VERSION`.
- **v16.33** – dijagnostika: iznad plana piše kada i kojom verzijom je plan napravljen (`data.planInfo`); u prozoru za izmenu ćelije „🔎“ prikazuje želju, proveru „vikend uz godišnji“ (šta je dan pre/posle bloka) i ID osobe.
- **v16.34** – blokovi noćnih se ne nižu prebrzo: između dva bloka noćnih iste osobe treba da prođe najmanje 4 dana (meko pravilo – `NIGHT_BLOCK_MIN_GAP`, `NIGHT_BLOCK_GAP_PENALTY` u `config.js`). Algoritam to izbegava pri dodeli noćnih i u oceni plana, ali prihvata ako bi inače smena ostala prazna. Godišnja simulacija: ovakvih slučajeva 40–60 % manje, broj praznih mesta isti.
- **v16.35** – SP-import preuzima i **RTH** → RTH i **FZA, AZV, KD** (kein Dienst) → „Frei (AZV)“ (minus sati). Stranica sa samo delom meseca (npr. samo 1. mart) više se ne preskače; dani kojih nema u PDF-u ostaju netaknuti, a datum izvoza se za takav mesec ne pamti. Upozorenje ako je u postojećem planu na dan RTH/Frei druga smena. Test: `tests/sp_codes_test.py`.
- **v16.36** – SP-import: **nepotpun mesec** (npr. samo 1. mart na kraju februarskog PDF-a) se **uopšte ne unosi**, pregled to samo napiše. **KK** (Kinderkrank) → K. Test: `tests/sp_codes_test.py`.
- **v16.37** – pravila radnog vremena (TV-Ärzte/St. Georg, radna verzija 2022): normalno **najviše 6 dana zaredom**; samo ako bi smena inače ostala prazna, algoritam sme do **12 dana zaredom** (`MAX_CONSECUTIVE_WORKDAYS_FALLBACK`), a u svakih 14 dana ostaju bar 2 slobodna (§ 8 st. 2). Svako dobija bar **1 slobodan vikend mesečno** (§ 8 st. 3: pet 23:30 – pon 7:00; noćna u petak i RTH se računaju, NEF ne); i to popušta tek na kraju, ako bi smena ostala prazna. Ručne izmene se ne blokiraju, ali daju upozorenje; iznad plana je spisak svih odstupanja (`js/plan/rulecheck.js`), uključujući 12-časovne smene (§ 7 st. 5: 4 zaredom, 8 u dve nedelje). Test: `tests/worktime_test.py`.
- **v16.38** – **upozorenje pre ručne izmene:** ako izmena krši pravilo ili želju, otvara se prozor („Abbrechen“ / „Trotzdem eintragen“); ništa se ne upisuje bez potvrde. Uz svako pravilo piše izvor: **Gesetz** (odmor § 5, 48 h u proseku § 3 ArbZG), **Tarifvertrag** (2 slobodna dana u 14, slobodan vikend, 12-časovne smene), **Eigene Regel** (6 dana, 3 noćne zaredom, 5 noćnih mesečno, NEF, vikend uz godišnji) ili **Wunsch** (i kad se osoba sa željenom smenom ukloni ili zameni). Prijavljuju se samo pogoršanja. **Želje i trajna pravila u planu:** ljubičast okvir + ★; neispunjeno crven okvir + „!“; legenda ispod plana, i na štampi. Smena upisana na dan odsustva se sada vidi (npr. „F/U“). Test: `tests/edit_warning_test.py`.
