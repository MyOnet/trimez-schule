---
name: RESCOOL Desktop
description: Die Startfläche nach der Anmeldung als ruhige Landeskarte mit Wegweiser zur nächsten Lektion.
colors:
  karte-papier: "#F1F2EE"
  karte-papier-nacht: "#18232C"
  tinte: "#17232C"
  tinte-nacht: "#E4EAEF"
  tinte2: "#4A5966"
  tinte2-nacht: "#A9B6C1"
  seeblau: "#1D5B82"
  seeblau-nacht: "#0F3550"
  seeblau-schrift-nacht: "#8FC0DF"
  wegweiser: "#FFCC00"
  wegweiser-nacht: "#F0C000"
  wegweiser-text: "#121A20"
  hoehenlinie: "#A8784A"
  hoehenlinie-nacht: "#6E9BB5"
  ufer: "#5B98BE"
  see: "#D2E4EF"
  see-nacht: "#112D40"
  dock: "#FBFBF8"
  dock-nacht: "#1F2C36"
  mast: "#9AA4AB"
  bergweg-rot: "#D52B1E"
typography:
  gruss:
    fontFamily: "Atkinson Hyperlegible Next Variable, system-ui, sans-serif"
    fontSize: "clamp(32px, 2.9vw, 44px)"
    fontWeight: 700
    lineHeight: 1.04
    letterSpacing: "-0.025em"
  ortsname:
    fontFamily: "Atkinson Hyperlegible Next Variable, system-ui, sans-serif"
    fontSize: "1.05rem"
    fontWeight: 500
    lineHeight: 1.3
  schild:
    fontFamily: "Atkinson Hyperlegible Next Variable, system-ui, sans-serif"
    fontSize: "1.02rem"
    fontWeight: 800
    lineHeight: 1.25
  leiste:
    fontFamily: "Atkinson Hyperlegible Next Variable, system-ui, sans-serif"
    fontSize: "0.9rem"
    fontWeight: 700
rounded:
  schild: "2px"
  fenster: "12px"
  dock: "18px"
  menue: "14px"
spacing:
  leiste: "38px"
  rand: "clamp(28px, 3.6vw, 56px)"
components:
  menueleiste:
    backgroundColor: "{colors.seeblau}"
    textColor: "#FFFFFF"
    height: "38px"
  wegweiser-blatt:
    backgroundColor: "{colors.wegweiser}"
    textColor: "{colors.wegweiser-text}"
    rounded: "{rounded.schild}"
    padding: "9px 36px 9px 14px"
  wegweiser-standort:
    backgroundColor: "#FFFFFF"
    textColor: "{colors.wegweiser-text}"
    rounded: "{rounded.schild}"
    padding: "10px 14px 9px"
  dock:
    backgroundColor: "{colors.dock}"
    textColor: "{colors.tinte}"
    rounded: "{rounded.dock}"
    padding: "8px 10px 6px"
---

# RESCOOL Desktop

Gilt für die Startfläche (Desktop, Handy-Startbildschirm, «Alle Apps»). Die Apps in den Fenstern behalten ihr eigenes System (stil.css: Schulheft und Leuchtmarker).

## Overview

Der Schultag ist eine Route. Der Desktop liegt auf einer ruhigen Landeskarte: Kartenweiss, Schummerung von Nordwesten, braune Höhenlinien, ein See in der tiefsten Ecke. Die nächste Lektion steht als gelber Wanderwegweiser da, mit Ziel, Zimmer und Gehzeit. Alles andere bleibt Arbeitsplatz: Fenster, Dock, Leiste, ohne Glas und ohne Farbverlauf. Nacht ist dieselbe Karte in Schiefer mit blauen Höhenlinien.

## Colors

### Primary
- **Seeblau** (#1D5B82, Nacht #0F3550) trägt die Leiste oben (Handy: Kopf). Auf Kartenweiss auch für Ortsnamen (Schule) und den Fokus.

### Secondary
- **Wegweisergelb** (#FFCC00) nur für «wohin als Nächstes»: Wegweiserblätter, das Personen-Kürzel oben rechts («Sie sind hier»), die laufende Lektion in der Leiste.

### Neutral
- Kartenweiss #F1F2EE / Schiefer #18232C als Grund, Tinte #17232C / #E4EAEF für Schrift, Dock #FBFBF8 / #1F2C36.
- Höhenlinien #A8784A (Nacht #6E9BB5), Ufer #5B98BE, See #D2E4EF.

### Named Rules
- Gelb heisst «dorthin». Nie als Dekoration, nie für Warnungen.
- Bergweg-Rot (#D52B1E) erscheint nur als weiss-rot-weisse Markierung an einem Blatt, wenn sich an der Lektion etwas geändert hat.

## Typography

Eine Schrift: Atkinson Hyperlegible Next, die auch auf Schildern lesbar bleibt. Gruss 700 in clamp(32px, 2.9vw, 44px); Schildtext 800 in 1.02rem, Gehzeiten mit Tabellenziffern; Schulname kursiv wie Gewässernamen auf der Karte.

## Layout

- Leiste 38px oben, volle Breite. Links unter der Leiste Gruss und Wegweiser (Breite 270 bis 320px). Neue Fenster öffnen rechts daneben, solange dort mindestens 640px Platz bleiben.
- Dock unten mittig, schwebend 12px über dem Rand. Beim Einrasten eines Fensters taucht es ab und kommt am unteren Rand zurück.
- Handy: Kopf in Seeblau, Uhr gross, Gruss, Wegweiser in voller Breite, App-Raster in 4 Spalten, Dock unten.

## Elevation & Depth

Drei Ebenen: Karte (flach), Schilder und Dock (kurzer, weicher Schatten), Fenster. Das aktive Fenster hebt sich deutlich (0 28px 70px -18px), inaktive treten zurück (0 6px 18px -8px, Titel und Symbol blasser). Schatten haben immer Versatz und Unschärfe.

## Shapes

Schilder sind fast eckig (2px) mit Pfeilspitze nach rechts; Fenster 12px; Dock 18px; Menüs 14px. Der Mast ist ein 9px breiter Metallstreifen links der Schilder.

## Components

### Wegweiser
- **Standort** (weisses Schild, ohne Pfeil): die Lektion, die gerade läuft, mit Zimmer und Ende.
- **Blatt** (gelb, Pfeil): bis zu drei nächste Lektionen heute mit Gehzeit («12 min», «1 h 05 min»); ist heute nichts mehr, der nächste Schultag mit Uhrzeit.
- **Fällt aus**: helleres Gelb, Ziel und Zeit durchgestrichen. **Änderung**: weiss-rot-weisse Markierung vor der Spitze, Art im Text.
- Klick öffnet die Lektion (Lehrpersonen) oder das Kursnotizbuch (Schüler/innen). Hover schiebt das Blatt 4px Richtung Ziel.

### Dock
Festes Papier mit feiner Kante. Läuft eine App, steht ein kurzer Strich darunter. Namen erscheinen als dunkles Schildchen über dem Symbol.

### Menüleiste
Seeblau, weisse Schrift; Marke, Titel der App im Vordergrund, Glocke, Datum und Uhr, Kürzel in Wegweisergelb. Im Menü: Karte «Wie das Gerät», «Tag», «Nacht».

## Do's and Don'ts

- Do: Die Karte bleibt ruhig; unter Gruss und Wegweiser treten die Höhenlinien zurück.
- Do: Zustand über Form zeigen (Standort, Pfeil, durchgestrichen), nicht nur über Farbe.
- Don't: Glas, Unschärfe oder Farbverläufe als Dekoration; App-Logos verändern; Gelb für anderes als den Weg.
- Don't: Kartensymbole, Beschriftungen oder Massstäbe als Schmuck; die Karte ist Grund, kein Inhalt.
