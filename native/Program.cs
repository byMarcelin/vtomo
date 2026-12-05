using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Windows.Automation;
using System.Windows.Automation.Text;
using Forms = System.Windows.Forms;

// Only timing/counts are retained. No key text is recorded or transmitted.
internal static class Program
{
    [StructLayout(LayoutKind.Sequential)] struct Point { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct GuiInfo {
        public int cbSize, flags;
        public IntPtr hwndActive, hwndFocus, hwndCapture, hwndMenuOwner, hwndMoveSize, hwndCaret;
        public Rect rcCaret;
    }
    delegate IntPtr HookProc(int code, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
    [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread, ref GuiInfo info);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hwnd, ref Point point);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int count);
    [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, HookProc callback, IntPtr module, uint thread);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    static readonly object Gate = new();
    static readonly Queue<long> Keys = new(), Backspaces = new();
    static HookProc Callback = OnKey;
    static IntPtr Hook;
    static volatile bool Password;
    static long LastKey, LastFocus, TypingStart, KeySequence;
    static int StreakKeys;
    static object Focus = new { source="idle", password=false };

    [STAThread] static void Main(string[] args)
    {
        Console.InputEncoding=new UTF8Encoding(false);
        Console.OutputEncoding=new UTF8Encoding(false);
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        if(args.Contains("--click-probe")){ClickProbe.Run();return;}
        if(args.Contains("--typing-probe")){TypingProbe.Run();return;}
        if(args.Contains("--shared-input-probe")){SharedInputProbe.Run();return;}
        if(args.Contains("--learning-probe")){SharedInputProbe.RunLearning();return;}
        AudioMonitor.Start();
        if(args.Contains("--audio-check")){
            using var player=new System.Media.SoundPlayer(args.Last());player.PlayLooping();
            for(int i=0;i<30;i++){Thread.Sleep(100);Console.WriteLine(JsonSerializer.Serialize(AudioMonitor.GetMetrics()));}
            player.Stop();return;
        }
        if (args.Contains("--self-test")) { SampleFocus(); Emit(); return; }
        DesktopInput.Start(args.Contains("--dry-run-input"));
        Hook = SetWindowsHookEx(13, Callback, IntPtr.Zero, 0);
        Console.WriteLine(JsonSerializer.Serialize(new {type="ready", keyboard=Hook!=IntPtr.Zero, desktopInput=true}));
        var focusThread = new Thread(() => {
            while(true) { try { SampleFocus(); } catch { Password=true; } Thread.Sleep(120); }
        }) { IsBackground=true };
        focusThread.SetApartmentState(ApartmentState.MTA);
        focusThread.Start();
        var timer = new Forms.Timer { Interval=125 };
        timer.Tick += (_,_) => Emit();
        timer.Start();
        AppDomain.CurrentDomain.ProcessExit += (_,_) => { if(Hook!=IntPtr.Zero) UnhookWindowsHookEx(Hook); };
        Forms.Application.Run();
    }

    static IntPtr OnKey(int code, IntPtr w, IntPtr l)
    {
        if(code>=0 && (w.ToInt64()==0x100 || w.ToInt64()==0x104) && !Password) {
            int key=Marshal.ReadInt32(l);
            bool modified=(GetAsyncKeyState(0x11)&0x8000)!=0 || (GetAsyncKeyState(0x12)&0x8000)!=0 || (GetAsyncKeyState(0x5B)&0x8000)!=0;
            if(!modified) {
                long now=Environment.TickCount64;
                lock(Gate) {
                    if(key==8) { Backspaces.Enqueue(now); LastKey=now; KeySequence++; }
                    else if(key==32 || key==13 || (key>=48&&key<=90) || (key>=96&&key<=111) || (key>=186&&key<=226)) {
                        if(now-LastKey>3000 || TypingStart==0) { TypingStart=now; StreakKeys=0; }
                        Keys.Enqueue(now); StreakKeys++; LastKey=now; KeySequence++;
                    }
                }
            }
        }
        return CallNextHookEx(Hook,code,w,l);
    }

    static void SampleFocus()
    {
        IntPtr hwnd=GetForegroundWindow();
        uint thread=GetWindowThreadProcessId(hwnd,out uint pid);
        var title=new StringBuilder(512); GetWindowText(hwnd,title,512);
        string process="";
        try { using var p=Process.GetProcessById((int)pid); process=p.ProcessName; } catch {}
        int? x=null,y=null; string source="window";
        var gui=new GuiInfo{cbSize=Marshal.SizeOf<GuiInfo>()};
        if(GetGUIThreadInfo(thread,ref gui) && gui.hwndCaret!=IntPtr.Zero) {
            var point=new Point{X=gui.rcCaret.Left,Y=(gui.rcCaret.Top+gui.rcCaret.Bottom)/2};
            if(ClientToScreen(gui.hwndCaret,ref point)) { x=point.X;y=point.Y;source="caret"; }
        }
        bool password=false;
        try {
            var element=AutomationElement.FocusedElement;
            password=element?.Current.IsPassword ?? false;
            if(element!=null && !password && x==null) {
                if(x==null && element.TryGetCurrentPattern(TextPattern.Pattern,out object tp)) {
                    var ranges=((TextPattern)tp).GetSelection();
                    if(ranges.Length>0) {
                        var range=ranges[0].Clone();
                        range.ExpandToEnclosingUnit(TextUnit.Character);
                        var bounds=range.GetBoundingRectangles();
                        if(bounds.Length>0 && bounds[0].Height>0) { x=(int)bounds[0].X;y=(int)(bounds[0].Y+bounds[0].Height/2);source="caret"; }
                    }
                }
                if(x==null) {
                    var rect=element.Current.BoundingRectangle;
                    if(!rect.IsEmpty && rect.Width>0 && rect.Height>0) { x=(int)(rect.X+rect.Width/2); y=(int)(rect.Y+Math.Min(rect.Height/2,100)); source="focus"; }
                }
            }
        } catch(ElementNotAvailableException) {} catch(InvalidOperationException) {} catch(COMException) {}
        Password=password;
        if(password) { lock(Gate) { Keys.Clear(); Backspaces.Clear(); TypingStart=0; StreakKeys=0; } }
        GetWindowRect(hwnd,out Rect window);
        if(x==null) {x=(window.Left+window.Right)/2;y=(window.Top+window.Bottom)/2;}
        lock(Gate) { Focus=new {source,x,y,password,process,title=password?"Private input":title.ToString(),pid,window=new {left=window.Left,top=window.Top,right=window.Right,bottom=window.Bottom}}; LastFocus=Environment.TickCount64; }
    }

    static void Emit()
    {
        long now=Environment.TickCount64;
        object focus; int count, burst, recentKeys, corrections,streakKeys; long last,age,typingStreakMs,keySequence;
        lock(Gate) {
            while(Keys.TryPeek(out long k) && now-k>15000) Keys.Dequeue();
            while(Backspaces.TryPeek(out long b) && now-b>10000) Backspaces.Dequeue();
            count=Keys.Count; burst=Keys.Count(k=>now-k<=5000);recentKeys=Keys.Count(k=>now-k<=2000);corrections=Backspaces.Count;focus=Focus;last=LastKey;age=now-LastFocus;
            typingStreakMs=TypingStart>0&&now-last<3000?now-TypingStart:0;streakKeys=typingStreakMs>0?StreakKeys:0;keySequence=KeySequence;
        }
        GetCursorPos(out Point mouse);
        // Fixed rolling windows deliberately avoid the first-keystroke WPM spike.
        Console.WriteLine(JsonSerializer.Serialize(new {type="telemetry",wpm=Math.Round(count*.8),burstWpm=Math.Round(burst*2.4),instantWpm=recentKeys*6,recentKeys,corrections,typingStreakMs,streakKeys,keySequence,idleMs=now-last,focus,focusAgeMs=age,mouse=new{x=mouse.X,y=mouse.Y},audio=AudioMonitor.GetMetrics()}));
    }
}
