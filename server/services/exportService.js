const ExcelJS = require('exceljs');

async function exportRowsToExcel(res, filename, sheetName, columns, rows) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Business Analytics Enterprise';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetName || 'Export');
  sheet.columns = columns.map((col) => ({
    header: col.header || col.key,
    key: col.key,
    width: col.width || 20
  }));

  sheet.getRow(1).font = { bold: true, color: { argb: 'FF111827' } };
  sheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF8FAFC' }
  };

  for (const row of rows) {
    sheet.addRow(row);
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  await workbook.xlsx.write(res);
  res.end();
}

module.exports = { exportRowsToExcel };
