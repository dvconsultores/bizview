# Voice commands

## What it is for

**Voice commands** let you ask by voice for what a dashboard already lets you choose by hand: the
period, the comparison, filters, maximizing a card or opening “View as table”. It only changes the
view; it does not create or change dashboards, download, send email or answer free questions.

## Who can use it

An administrator must enable voice commands on the installation (Administration → AI) and grant you
permission in Administration → Users. Without that permission there is no microphone. You can turn
it off whenever you want in Profile. On phones and tablets the microphone appears whenever you have
permission; on desktop only if the super user enables “Show on desktop too”.

## How to

Tap the floating microphone once and speak: when you stop talking, the recording is sent by itself
after 2 seconds of silence, with no need to tap again. You can also hold it and release to
send. Recording stops at 20 seconds; if you do not speak within 8 seconds it is cancelled. You see
“Listening…”, then “Transcribing…”, then the recognised text for a few seconds. What changes is
applied to the dashboard URL exactly as when you use **Filters** or Parameters: the link can be
shared, PDF and CSV respect it, and the toast shows a summary with **Undo**.

## Options

- Open a dashboard: “open sales by brand” or “open customers by amount”.
- Period: “today”, “yesterday”, “this week”, “this month”, “last month”, “December”, “2026”,
  “December 2026”, “from November 1 to 15”, “this year”, “2025”, “last quarter”.
- Comparison: “compared with last month”, “December compared October”, “December against October”,
  “December in comparison with October”, “versus the previous year”, “2026 against 2025”, “no
  comparison”.
- Filters: “filter by biological forte”, “filter by reveex and calbos”, “filter by brand reveex and
  seller Jesús”, “show only the customer Biológicos Forte”, “apply brand Reveex”, “remove the brand
  filter”, “clear all filters”. You can name any value that appears in the dashboard's filters;
  when you do not name the dimension, every dimension is searched.
- Cards: “maximize customers by amount”, “next”, “previous”, “close”.
- Table: “show the table of products”.

If you ask for something that is not a dashboard control —cook a recipe, a joke, the weather, an
email or a download— it answers “I cannot do that by voice” and changes nothing. A phrase mixing a
dashboard command with a forbidden request is refused as a whole.

Spoken replies are optional and off by default: when you turn them on, only the summary sentence
Bizview builds from the figures you already see is sent to the provider.

## Common problems

If the microphone does not appear, check in this order: that the installation has the provider key
and voice commands on; that an administrator granted you permission; that you did not turn it off in
Profile; that you have not reached your monthly limit or the installation's; and, on desktop, that
the super user enabled the desktop option. If the browser denied the microphone, enable it in the
browser's permissions. If the provider fails or takes too long you see “Not understood” and nothing
is applied.

The audio and its transcript are sent to the voice provider from the backend; the browser never
talks to the provider directly. If the interpreter does not understand the phrase, a catalogue of
names is sent as well (dashboards, periods, dimensions and cards), never warehouse values, rows or
identities. Audio is not stored; transcripts are kept 30 days to review recognitions and then
deleted.

## Related

- [Read a report](app:/ayuda?tema=ver-reporte)
- [Report parameters and filters](app:/ayuda?tema=parametros-y-filtros-del-reporte)
- [Filters and periods](app:/ayuda?tema=filtros-y-periodos)
