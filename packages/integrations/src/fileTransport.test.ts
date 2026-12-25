import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { FileSourceTransport } from './fileTransport.js'

async function collect(transport: FileSourceTransport): Promise<Readonly<Record<string, unknown>>[]> {
  const rows: Readonly<Record<string, unknown>>[] = []
  for await (const row of transport.read({})) rows.push(row)
  return rows
}

describe('FileSourceTransport', () => {
  it('reads raw records from a CSV buffer with a header row', async () => {
    const csv = 'Vorname,Nachname,Geburtsjahr\nAnna,Beck,2010\nTom,Meyer,2005\n'
    const transport = new FileSourceTransport({ key: 'members.csv', format: 'csv', buffer: Buffer.from(csv, 'utf-8') })
    const rows = await collect(transport)
    expect(rows).toEqual([
      { Vorname: 'Anna', Nachname: 'Beck', Geburtsjahr: '2010' },
      { Vorname: 'Tom', Nachname: 'Meyer', Geburtsjahr: '2005' },
    ])
  })

  it('reads a German Excel CSV with semicolons, a BOM and a ragged row instead of failing the whole file', async () => {
    const csv = '\uFEFFVorname;Nachname;Geburtsjahr\r\nAnna;Beck, geb. Roth;2010\r\nTom;Meyer\r\n'
    const transport = new FileSourceTransport({ key: 'members.csv', format: 'csv', buffer: Buffer.from(csv, 'utf-8') })
    const rows = await collect(transport)
    expect(rows).toEqual([
      { Vorname: 'Anna', Nachname: 'Beck, geb. Roth', Geburtsjahr: '2010' },
      { Vorname: 'Tom', Nachname: 'Meyer' },
    ])
  })

  it('reads umlauts from a Windows-1252 CSV, in the header as well as in the values', async () => {
    const csv = 'Vorname;Straße\r\nJürgen;Müllerweg\r\n'
    const transport = new FileSourceTransport({ key: 'members.csv', format: 'csv', buffer: Buffer.from(csv, 'latin1') })
    expect(await collect(transport)).toEqual([{ Vorname: 'Jürgen', Straße: 'Müllerweg' }])
  })

  it('does not interpret column values -- everything stays a raw string', async () => {
    const csv = 'IBAN,Aktiv\nDE00000000000000000000,true\n'
    const transport = new FileSourceTransport({ key: 'members.csv', format: 'csv', buffer: Buffer.from(csv, 'utf-8') })
    const rows = await collect(transport)
    expect(rows[0]?.['Aktiv']).toBe('true')
    expect(typeof rows[0]?.['Aktiv']).toBe('string')
  })

  it('reads raw records from an XLSX buffer with a header row', async () => {
    const workbook = new ExcelJS.Workbook()
    const worksheet = workbook.addWorksheet('Mitglieder')
    worksheet.addRow(['Vorname', 'Nachname', 'Geburtsjahr'])
    worksheet.addRow(['Anna', 'Beck', 2010])
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer())

    const transport = new FileSourceTransport({ key: 'members.xlsx', format: 'xlsx', buffer })
    const rows = await collect(transport)
    expect(rows).toEqual([{ Vorname: 'Anna', Nachname: 'Beck', Geburtsjahr: '2010' }])
    expect(typeof rows[0]?.['Geburtsjahr']).toBe('string')
  })

  it('takes the header from the first delivered row, not from sheet row 1', async () => {
    // eachRow({ includeEmpty: false }) ueberspringt leere Zeilen: bei einer Datei mit Leerzeile
    // oben waere der Callback nie mit rowNumber === 1 aufgerufen worden, headers waere leer
    // geblieben und jeder Datensatz ein leeres Objekt -- ohne jede Fehlermeldung.
    const workbook = new ExcelJS.Workbook()
    const worksheet = workbook.addWorksheet('Mitglieder')
    worksheet.addRow([])
    worksheet.addRow(['Vorname', 'Nachname'])
    worksheet.addRow(['Anna', 'Beck'])
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer())

    const transport = new FileSourceTransport({ key: 'members.xlsx', format: 'xlsx', buffer })
    expect(await collect(transport)).toEqual([{ Vorname: 'Anna', Nachname: 'Beck' }])
  })

  it('ignores options.since for file transports and returns every row', async () => {
    const csv = 'Vorname\nAnna\nTom\n'
    const transport = new FileSourceTransport({ key: 'members.csv', format: 'csv', buffer: Buffer.from(csv, 'utf-8') })
    const rows: unknown[] = []
    for await (const row of transport.read({ since: new Date('2099-01-01') })) rows.push(row)
    expect(rows).toHaveLength(2)
  })
})
