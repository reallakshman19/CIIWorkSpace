// Synthetic shipped mock inputs observed in reference UI; only data, no reference logic.
export const macroMock = {
  "model": {
    "name": "psmap-original-model.csv",
    "text": "Support No,Bore,pipe,DTXR,Support Gap,Mandatory\r\nPS-123.1,200,\"ASIM-1885-PL-8\"\"-S8810109-PP-01\",GUIDE PDO-TYPE-604A/B,10,Yes\r\nPS-123.2,200,\"ASIM-1885-PL-8\"\"-S8810109-PP-01\",Pipe Rest XRT01,25mm GAP BETWEEN BOP AND TOS,No\r\nPS-126.1,200,\"ASIM-1885-PL-8\"\"-S8810110-PP-01\",PIPE STOP TYPE-602,20,Yes",
    "delimiter": ","
  },
  "reference": {
    "name": "psmap-original-reference.csv",
    "text": "Line No,Node,Support No,Pipe size,ISONOTE,Mandatory\r\n\"ASIM-1885-PL-8\"\"-S8810109-01\",5790,PS-123.1,8,\"DO NOT REST [25mm GAP], GUIDE(1kN), [GUIDE GAP=10mm]\",Yes\r\n\"ASIM-1885-PL-8\"\"-S8810109-01\",5790,PS-123.2,8,\"DO NOT REST [25mm GAP], GUIDE(1kN), [GUIDE GAP=10mm]\",Yes\r\n\"ASIM-1885-PL-8\"\"-S8810110-01\",6690,PS-126.1,8,\"REST(2kN), LINE STOP(3kN), [LINE STOP GAP=20mm]\",Yes",
    "delimiter": ","
  },
  "ps": {
    "name": "psnm-table1Text.tsv",
    "text": "PS NAME\tPosition\tp1bore\tMandatory\nPS-12231/DATUM\tE 438023.221mm S 1140070.762mm U 1184.15mm\t150.00\t\nPS-12697/DATUM\tE 604665.151mm S 1092727mm U 607.15mm\t100.00\t",
    "delimiter": "tsv-literal"
  },
  "nodes": {
    "name": "psnm-table2Text.tsv",
    "text": "Node\tX\tY\tZ\tBore\tMandatory\n22140\t-724492.312 mm.\t998.952 mm.\t-110590.633 mm.\t150\tYES\n20015\t-699514.875 mm.\t3024.352 mm.\t-115566.000 mm.\t\t",
    "delimiter": "tsv-literal"
  },
  "diameter": {
    "name": "psnm-table3Text.tsv",
    "text": "Node\tDia(mm)\n22140\t168.3\n20015\t273",
    "delimiter": "tsv-literal"
  },
  "mandatoryPs": {
    "name": "psnm-table4AText.tsv",
    "text": "Mandatory PS Name\nPS-12231/DATUM\nPS-12697/DATUM",
    "delimiter": "tsv-literal"
  },
  "mandatoryNodes": {
    "name": "psnm-table4BText.tsv",
    "text": "Mandatory Node No\n22140\n20015\n22220",
    "delimiter": "tsv-literal"
  }
};
