# Runs a command on a desktop of its own, which Windows never shows: its windows are real (they
# draw, take focus and can be photographed by Playwright) but do not appear on the screen of who is
# at the computer, nor take the focus from a game or from what they are typing. Moving a window off
# the screen comes too late: it has already taken the focus by then.
#
# The command line comes in HIDDEN_DESKTOP_COMMAND, so nothing is quoted twice. Its output and exit
# code are passed on, and everything it started ends with it. Used by tools/in-background.mjs.
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

public static class HiddenDesktop {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct STARTUPINFO {
    public int cb; public string lpReserved; public string lpDesktop; public string lpTitle;
    public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
    public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int pid, tid; }
  [StructLayout(LayoutKind.Sequential)]
  struct BASIC_LIMITS {
    public long perProcessTime, perJobTime; public uint flags; public UIntPtr minWorkingSet, maxWorkingSet;
    public uint activeProcesses; public UIntPtr affinity; public uint priority, scheduling;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct EXTENDED_LIMITS {
    public BASIC_LIMITS basic; public ulong io1, io2, io3, io4, io5, io6;
    public UIntPtr processMemory, jobMemory, peakProcess, peakJob;
  }

  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateDesktopW(string name, IntPtr device, IntPtr mode, int flags, uint access, IntPtr security);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CreateProcessW(string app, StringBuilder command, IntPtr pa, IntPtr ta, bool inherit,
    uint flags, IntPtr env, string cwd, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
  [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int which);
  [DllImport("kernel32.dll")] static extern bool SetHandleInformation(IntPtr handle, uint mask, uint flags);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateJobObjectW(IntPtr security, IntPtr name);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool SetInformationJobObject(IntPtr job, int kind, ref EXTENDED_LIMITS info, int size);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll")] static extern uint ResumeThread(IntPtr thread);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr process, out uint code);

  static Exception Failure(string step) {
    return new Exception(step + ": " + new Win32Exception(Marshal.GetLastWin32Error()).Message);
  }

  public static int Run(string command, string cwd) {
    string name = "aurelium-" + Guid.NewGuid().ToString("N");
    IntPtr desktop = CreateDesktopW(name, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
    if (desktop == IntPtr.Zero) throw Failure("CreateDesktop");
    // The job ends the whole tree with this process, even when it is the one killed.
    IntPtr job = CreateJobObjectW(IntPtr.Zero, IntPtr.Zero);
    var limits = new EXTENDED_LIMITS();
    limits.basic.flags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    if (!SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(limits))) throw Failure("SetInformationJobObject");

    var si = new STARTUPINFO();
    si.cb = Marshal.SizeOf(si);
    si.lpDesktop = "winsta0\\" + name;
    si.dwFlags = 0x100; // STARTF_USESTDHANDLES
    si.hStdInput = GetStdHandle(-10); si.hStdOutput = GetStdHandle(-11); si.hStdError = GetStdHandle(-12);
    foreach (var handle in new[] { si.hStdInput, si.hStdOutput, si.hStdError }) SetHandleInformation(handle, 1, 1);
    PROCESS_INFORMATION pi;
    // CREATE_SUSPENDED: nothing it starts may escape the job.
    if (!CreateProcessW(null, new StringBuilder(command), IntPtr.Zero, IntPtr.Zero, true, 0x4, IntPtr.Zero, cwd, ref si, out pi))
      throw Failure("CreateProcess");
    if (!AssignProcessToJobObject(job, pi.hProcess)) throw Failure("AssignProcessToJobObject");
    ResumeThread(pi.hThread);
    WaitForSingleObject(pi.hProcess, 0xFFFFFFFF);
    uint code;
    GetExitCodeProcess(pi.hProcess, out code);
    CloseDesktop(desktop);
    return (int)code;
  }
}
'@

exit [HiddenDesktop]::Run($env:HIDDEN_DESKTOP_COMMAND, (Get-Location).Path)
