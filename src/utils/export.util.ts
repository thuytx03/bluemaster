import FileSaver from "file-saver";
import * as XLSX from "xlsx";

export type Header = { [key: string]: string };
export type ColumnWidth = { wch: number };
export const exportToExcel = (dataArray: any[], fileName: string, wscols: ColumnWidth[], header: Header[]) => {
    const fileType =
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8";
    const fileExtension = ".xlsx";

    // Tạo worksheet và thêm header tiếng Việt or Tiếng Anh...
    const ws = XLSX.utils.json_to_sheet(header, { skipHeader: true });

    // Thêm dữ liệu chính vào worksheet
    XLSX.utils.sheet_add_json(ws, dataArray, {
        skipHeader: true,
        origin: "A2", // Dữ liệu bắt đầu từ dòng 2
    });

    // Thiết lập độ rộng cột
    ws["!cols"] = wscols;

    // Tạo workbook
    const wb = { Sheets: { data: ws }, SheetNames: ["data"] };

    // Xuất workbook thành buffer
    const excelBuffer = XLSX.write(wb, { bookType: "xlsx", type: "array" });

    // Tạo Blob và lưu file
    const data = new Blob([excelBuffer], { type: fileType });
    FileSaver.saveAs(data, fileName + fileExtension);
};
export const exportToTXT = (data: string, fileName: string) => {
    const blob = new Blob([data], { type: 'text/plain;charset=utf-8' });
    FileSaver.saveAs(blob, fileName.endsWith(".txt") ? fileName : `${fileName}.txt`)
};
export const exportToJson = (data: any, fileName: string) => {
    const jsonString = typeof data === "string" ? data : JSON.stringify(data, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    FileSaver.saveAs(blob, fileName.endsWith('.json') ? fileName : `${fileName}.json`);
};/** CSV with a UTF-8 BOM so Excel opens Vietnamese text correctly; every cell is quoted. */
/**
 * Neutralises CSV formula injection: a text cell starting with = + - @ tab or CR
 * is prefixed with `'` so Excel / Sheets show it as text instead of running it.
 * Numbers (and number-like text such as "-5" or "+84 912 345 678") are kept as-is.
 * (xlsx export is safe already: SheetJS writes strings as text cells, never formulas.)
 */
export const neutralizeFormula = (val: unknown): string => {
    const text = String(val ?? "");
    if (typeof val === "number" || typeof val === "bigint") return text;
    if (/^[+-]?\d[\d\s.,]*$/.test(text)) return text;
    return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
};
export const exportToCSV = (headers: string[], rows: unknown[][], fileName: string) => {
    const escape = (val: unknown) => `"${neutralizeFormula(val).replace(/"/g, '""')}"`;
    const content = "﻿" + [headers, ...rows].map((row) => row.map(escape).join(",")).join("\n");
    const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
    FileSaver.saveAs(blob, fileName.endsWith(".csv") ? fileName : `${fileName}.csv`);
};
