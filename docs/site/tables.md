# Tables

Attach a CSV, TSV or Excel file (`.xlsx`) and ask about its numbers. A language model guesses sums. Kabto works them out on the cells of the file, on your device, and shows which rows it used.

## Ask a plain question

These work with any model, also the smallest one:

- "Total sales by month"
- "What is the average price?"
- "How many orders from Spain"
- "Top 5 products by revenue"
- "Quel est le total des ventes par mois ?"

Above the answer you see a card with the result. Open **Rows used** to see the numbers of the rows, as in a spreadsheet, and the first 20 of them. The model gets the same result and is told to repeat it. If the answer and the card say something different, the card is what the cells say.

Kabto does this only when it understands every word of the question, in English or French, and only one table and one column fit. In all other cases there is no card, and the model answers alone, as with any other file. Then check its numbers.

## With a model that uses tools

Such a model can ask the **Table calculator** itself, for more than the plain questions: sum, average, median, smallest, largest, count, different values, filters, groups, sorting and the first ones. Open the call to read what it asked and what came back. You can turn the tool off under Extensions. Then the cards are off as well.

## How the cells are read

- **Numbers.** 1,234.50 and 1.234,50 and 1 234,50, (120) for minus 120, 12%, $1,200, 1200 EUR. Results are exact, not rounded on the way.
- **"1,234" alone** can be one thousand or a little more than one. The rest of the column decides, then the other columns. If nothing decides, the tool chooses one and says so, and there is no card.
- **Currencies.** Euros and dollars are never added together.
- **Totals.** A last row called Total, Sum or Subtotal is left out, and the card says so.
- **Dates.** 03/04/2026 is the 3rd of April or the 4th of March. The other dates of the column decide. If they do not, there is no card.
- **What cannot be read** is left out, counted and named, never taken for zero.

## Limits

- One table at a time. Tables are not joined, and there are no charts, percentages of a total or formulas.
- At most 100,000 rows, 200 columns and 5 million characters in one table. A larger one is refused, not cut.
- An Excel formula counts with the result that was saved in the file. Without one, the cell is left out.
- Hidden rows of an Excel sheet are counted.
- Only files attached to a chat or to a task of the Agent. Files of a project and of the library go to the model as text. So do OpenDocument tables, and files attached before this part existed: attach them again.
- A table can be read wrongly when it has several headers, merged cells or notes between the rows. Look at the rows used.

## What we tested

Small tables with known results, sums compared with a second way of adding, a table of 50,000 rows, and hostile cells, on every change. The models were stand-ins: how well a real model uses the tool, or repeats the number, is not tested yet.
