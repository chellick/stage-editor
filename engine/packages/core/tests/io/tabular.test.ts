import {test,expect} from 'bun:test'
import {strToU8,zipSync} from 'fflate'
import {cellsToText,parseCells,spreadsheetRows} from '#core/io/tabular'

test('pasting mixed-language CSV, Excel separators and embedded quotes',()=>{
 const rows=[['Месяц','Данные'],['Май; новый','12,5'],['Line\n"2"','0']]
 expect(parseCells('sep=;\r\n'+cellsToText(rows,';'))).toEqual(rows)
 expect(parseCells(cellsToText(rows))).toEqual(rows)
 expect(parseCells('\uFEFFx,y,z\r\n1,2,"hello, world"\r\n')).toEqual([['x','y','z'],['1','2','hello, world']])
 expect(()=>parseCells('a,b,c\n"no')).toThrow()
 expect(()=>parseCells('a,'.repeat(129))).toThrow()
})
const env='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
function data(xml:string){
 return zipSync({
   'xl/workbook.xml':strToU8('<workbook '+env+'><sheets><sheet name="Лист" r:id="r1"/><sheet name="Private" state="hidden" r:id="r2"/></sheets></workbook>'),
   'xl/_rels/workbook.xml.rels':strToU8('<Relationships><Relationship Id="r1" Target="/xl/worksheets/report.xml"/><Relationship Id="r2" Target="worksheets/other.xml"/></Relationships>'),
   'xl/worksheets/report.xml':strToU8('<worksheet '+env+'><sheetData>'+xml+'</sheetData></worksheet>'),
   'xl/worksheets/other.xml':strToU8('<worksheet '+env+'><sheetData><row r="1"><c r="A1"><v>6</v></c></row></sheetData></worksheet>'),
   'xl/sharedStrings.xml':strToU8('<sst '+env+'><si><r><t>Q</t></r><r><t>1</t></r></si></sst>'),
   'xl/styles.xml':strToU8('<styleSheet '+env+'><cellXfs><xf numFmtId="0"/><xf numFmtId="10"/></cellXfs></styleSheet>')
 })
}
test('only visible sheets, native coordinates, shared strings, cached values, dates and percentages',()=>{
 const bytes=data('<row r="2"><c r="B2" t="s"><v>0</v></c><c r="C2" t="inlineStr"><is><t>План</t></is></c></row><row r="3"><c r="B3"><f>3+4</f><v>7</v></c><c r="C3" s="1"><v>0.145</v></c></row>')
 expect(spreadsheetRows(bytes)).toEqual([{name:'Лист',x:1,y:1,rows:[['Q1','План'],['7','14.5%']]}])
 expect(()=>spreadsheetRows(data('<row r="77777777"><c r="ZZ9999"><v>0</v></c></row>'))).toThrow()
})
