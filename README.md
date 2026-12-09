# Jovans Dienstplaner

Plan dežurstava za anesteziju (FA/AA, Früh/Spät/Nacht, vikend, AZV, Saal-noći).

## Kako se otvara

| Gde | Koji fajl |
|---|---|
| GitHub Pages: https://jovanjocovic-maker.github.io/dienstplan/ | `index.html` |
| Računar, NAS | `index.html` (učitava fajlove iz `css/` i `js/`) |
| iPad / iPhone (iz aplikacije Fajlovi) | `dist/dienstplaner.html` – sve u jednom fajlu |

Posle svake izmene u `css/` ili `js/` napravi novi jedan-fajl:

```
python3 tools/build.py
```

## Gde je šta

```
index.html                 HTML struktura (kartice, forme, modali)
css/style.css              Izgled (boje, raspored)

js/core/                   Osnova – koriste je svi ostali delovi
  config.js                Tipovi smena (sati, oznake), meseci, dani
  (features/profile.js)     Profil radnika: prekovremeni (prenos + ručna izmena), prosek 6 meseci, godišnji, želje
  employees-model.js       Radnici: stalni ID (P1…), važenje po mesecima, istorija procenta/uloge, čuvanje 2 godine
  plans.js                 Planovi po mesecima (data.plans["2026-12"])
  state.js                 Podaci aplikacije (zaposleni, želje, pravila, plan)
  storage.js               Čuvanje u browseru + Backup/Restore (JSON)
  crypto.js                Šifrovanje (AES-256-GCM, ključ iz lozinke – PBKDF2)
  github-sync.js           Čuvanje na GitHub-u (privatni repo), imena šifrovana
  datafile.js              Automatsko čuvanje u JSON fajl (Edge/Chrome), npr. na mrežnom disku
  holidays.js              Praznici (samo Sachsen)
  dates.js                 Pomoćne funkcije za datume (vikend, dan u nedelji)

js/ui/ui.js                Toast poruke, prozori, promena meseca i kartica

js/features/               Kartice aplikacije
  employees.js             Team: dodavanje/brisanje zaposlenih
  wishes.js                Wünsche: želje (Urlaub, FREI, KEIN_…)
  rules.js                 Regeln: trajna pravila po danu u nedelji

js/algorithm/              Algoritam za pravljenje plana
  generate.js              150 simulacija, bira najbolju
  simulate.js              Jedna simulacija: faze 0–8 + bodovanje
  constraints.js           Ko sme da radi kada (canWork), odmor posle noćne

js/plan/                   Prikaz i ručna izmena plana
  render.js                Tabela plana + statistika
  edit.js                  Klik na ćeliju → promena smene
  stats.js                 Ponovno računanje statistike

js/export/excel.js         Excel export

js/main.js                 Start aplikacije

tools/build.py             Pravi dist/dienstplaner.html
```

## Pravila za izmene

- Jedna izmena = jedan fajl (ili što manje fajlova).
- Redosled `<script>` tagova u `index.html` je bitan: core → ui → features → algorithm → plan → export → main.
- Podaci u browseru se čuvaju pod ključem `dienstplaner_v15` – ne menjati bez migracije, inače se gube sačuvani podaci.

## Verzije

- **v15** – original, jedan fajl (commit `f2a7238`)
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
