// Opens a cash drawer connected to the receipt printer's RJ11 (DK) port.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

// ESC p m t1 t2 — pulse on drawer pin 2 (use 0x01 as the third byte for pin 5)
const KICK = Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa]);

// Windows: send raw bytes through the print spooler (winspool), bypassing the driver's page rendering
const WINDOWS_SCRIPT = `
param([string]$PrinterName, [string]$DataFile)
$ErrorActionPreference = 'Stop'
if (-not $PrinterName) {
  $PrinterName = (Get-CimInstance Win32_Printer | Where-Object { $_.Default } | Select-Object -First 1).Name
}
if (-not $PrinterName) { throw 'No printer selected and no default printer set' }
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class RawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO {
    public string pDocName;
    public string pOutputFile;
    public string pDataType;
  }
  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool ClosePrinter(IntPtr handle);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern int StartDocPrinter(IntPtr handle, int level, [In] DOCINFO info);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndDocPrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool StartPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool WritePrinter(IntPtr handle, byte[] bytes, int count, out int written);

  public static void Send(string printer, byte[] bytes) {
    IntPtr handle;
    if (!OpenPrinter(printer, out handle, IntPtr.Zero)) throw new Exception("Cannot open printer: " + printer);
    try {
      DOCINFO info = new DOCINFO { pDocName = "Open cash drawer", pDataType = "RAW" };
      if (StartDocPrinter(handle, 1, info) == 0) throw new Exception("Cannot start print job");
      try {
        StartPagePrinter(handle);
        int written;
        if (!WritePrinter(handle, bytes, bytes.Length, out written) || written != bytes.Length)
          throw new Exception("Cannot write to printer");
        EndPagePrinter(handle);
      } finally { EndDocPrinter(handle); }
    } finally { ClosePrinter(handle); }
  }
}
'@
[RawPrinter]::Send($PrinterName, [System.IO.File]::ReadAllBytes($DataFile))
`;

function run(command, args) {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: 15000, windowsHide: true }, (error, _stdout, stderr) => {
      if (error) resolve({ success: false, error: (stderr || error.message).trim().split('\n')[0] });
      else resolve({ success: true });
    });
  });
}

async function openCashDrawer(printerName) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanvault-drawer-'));
  try {
    const dataFile = path.join(dir, 'kick.bin');
    fs.writeFileSync(dataFile, KICK);

    if (process.platform === 'win32') {
      const script = path.join(dir, 'kick.ps1');
      fs.writeFileSync(script, WINDOWS_SCRIPT, 'utf8');
      const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-DataFile', dataFile];
      if (printerName) args.push('-PrinterName', printerName);
      return await run('powershell.exe', args);
    }

    // Linux / macOS (CUPS)
    const args = ['-o', 'raw'];
    if (printerName) args.push('-d', printerName);
    args.push(dataFile);
    return await run('lp', args);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { openCashDrawer };
