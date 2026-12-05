using System.Runtime.InteropServices;
using System.Text.Json;
using System.IO;

// One short-lived input ticket. Targeted typing focuses and inserts at contact.
internal static class DesktopInput
{
    [StructLayout(LayoutKind.Sequential)] struct Point { public int X,Y; }
    [StructLayout(LayoutKind.Sequential)] struct MouseInput { public int X,Y; public uint Data,Flags,Time; public UIntPtr Extra; }
    [StructLayout(LayoutKind.Sequential)] struct KeyboardInput { public ushort Key,Scan; public uint Flags,Time; public UIntPtr Extra; }
    [StructLayout(LayoutKind.Explicit)] struct InputUnion { [FieldOffset(0)] public MouseInput Mouse; [FieldOffset(0)] public KeyboardInput Keyboard; }
    [StructLayout(LayoutKind.Sequential)] struct Input { public uint Type; public InputUnion Union; }
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y);
    [DllImport("user32.dll",EntryPoint="SystemParametersInfoW")] static extern bool WheelRouting(uint action,uint parameter,out uint value,uint flags);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window,uint flags);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint pid);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window,IntPtr after,int x,int y,int width,int height,uint flags);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr FindWindow(string className,string? windowName);
    [DllImport("user32.dll",EntryPoint="GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr window,int index);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window,uint command);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr window,IntPtr dc,uint flags);
    [DllImport("user32.dll")] static extern bool ScreenToClient(IntPtr window,ref Point point);
    [DllImport("user32.dll")] static extern IntPtr ChildWindowFromPointEx(IntPtr window,Point point,uint flags);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool PostMessage(IntPtr window,uint message,IntPtr wParam,IntPtr lParam);
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left,Top,Right,Bottom; }
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window,out Rect rect);
    [DllImport("user32.dll")] static extern int GetWindowRgn(IntPtr window,IntPtr region);
    [DllImport("gdi32.dll")] static extern IntPtr CreateRectRgn(int left,int top,int right,int bottom);
    [DllImport("gdi32.dll")] static extern bool PtInRegion(IntPtr region,int x,int y);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
    [DllImport("user32.dll",SetLastError=true)] static extern uint SendInput(uint count,Input[] inputs,int size);
    sealed record Ticket(string Id,Point Point,IntPtr Window,long At,bool Concurrent,Rect Bounds);
    static Ticket? Pending;
    static readonly HashSet<uint> Excluded=new();
    static readonly HashSet<IntPtr> Overlays=new();
    static bool DryRun;
    public static void Start(bool dryRun=false)
    {
        DryRun=dryRun;
        Task.Run(()=>{
            string? line;
            while((line=Console.ReadLine())!=null){
                if(line.Length>32768)continue;
                try { using var doc=JsonDocument.Parse(line);Command(doc.RootElement); }
                catch(Exception error){Reply("",false,error.Message);}
            }
        });
    }
    static IntPtr Root(Point point){
        var window=GetAncestor(WindowFromPoint(point),2);
        // WindowFromPoint can return a layered overlay even with WS_EX_TRANSPARENT.
        while(window!=IntPtr.Zero){
            bool transparent=Overlays.Contains(window)||(GetWindowLongPtr(window,-20).ToInt64()&0x20)!=0;
            if(!transparent&&IsWindowVisible(window)&&GetWindowRect(window,out var rect)&&point.X>=rect.Left&&point.X<rect.Right&&point.Y>=rect.Top&&point.Y<rect.Bottom){
                var region=CreateRectRgn(0,0,0,0);try{int shape=GetWindowRgn(window,region);if(shape==0||PtInRegion(region,point.X-rect.Left,point.Y-rect.Top))return window;}finally{DeleteObject(region);}
            }
            window=GetWindow(window,2);
        }
        return IntPtr.Zero;
    }
    static void Reply(string id,bool ok,string message,long? window=null,bool deferred=false,bool retryable=false)=>Console.WriteLine(JsonSerializer.Serialize(new {type="desktop-input",id,ok,message,window,deferred,retryable}));
    static System.Windows.Automation.AutomationElement? ElementAt(IntPtr window,Point point){
        var root=System.Windows.Automation.AutomationElement.FromHandle(window);
        var walker=System.Windows.Automation.TreeWalker.ControlViewWalker;
        System.Windows.Automation.AutomationElement? Find(System.Windows.Automation.AutomationElement parent,int depth){
            if(depth>16)return parent;
            var child=walker.GetFirstChild(parent);int visited=0;
            while(child!=null&&visited++<350){
                var rect=child.Current.BoundingRectangle;
                if(!rect.IsEmpty&&rect.Contains(point.X,point.Y))return Find(child,depth+1)??child;
                child=walker.GetNextSibling(child);
            }
            return parent;
        }
        return Find(root,0);
    }
    sealed record BackgroundResult(bool Ok,string Message,bool Retryable=false);
    sealed class AutomationAttempt {
        int state;
        public bool Begin()=>Interlocked.CompareExchange(ref state,1,0)==0;
        public bool Active=>Volatile.Read(ref state)==1;
        public int Cancel()=>Interlocked.Exchange(ref state,2);
    }
    static int automationBusy;
    static bool ReadAutomation<T>(Func<T> read,out T value){
        value=default!;if(Interlocked.CompareExchange(ref automationBusy,1,0)!=0)return false;
        var work=Task.Run(()=>{try{return read();}finally{Volatile.Write(ref automationBusy,0);}});
        try{if(!work.Wait(600))return false;value=work.Result;return true;}catch{return false;}
    }
    static BackgroundResult? AutomationAction(Ticket ticket,string kind,JsonElement command,AutomationAttempt attempt){
        bool attempted=false;
        try{
            var element=ElementAt(ticket.Window,ticket.Point);var walker=System.Windows.Automation.TreeWalker.ControlViewWalker;
            for(int depth=0;element!=null&&depth<10;depth++,element=walker.GetParent(element)){
                if(element.Current.IsPassword)return new(false,"I will not operate a private input.");
                if(kind=="type-at"&&element.TryGetCurrentPattern(System.Windows.Automation.ValuePattern.Pattern,out var valueObject)){
                    var value=(System.Windows.Automation.ValuePattern)valueObject;if(value.Current.IsReadOnly)continue;
                    var text=command.GetProperty("text").GetString()??"";
                    if(text.Length==0||text.Length>4000||text.Any(c=>char.IsControl(c)&&c!='\n'&&c!='\r'&&c!='\t'))return new(false,"Invalid typing text.");
                    bool replace=command.TryGetProperty("replace",out var r)&&r.ValueKind==JsonValueKind.True;
                    var insertion=replace?text:value.Current.Value+text;if(!attempt.Begin())return null;attempted=true;value.SetValue(insertion);
                    // Browser accessibility providers can apply SetValue
                    // asynchronously. Confirm the entire value before reporting
                    // success or restoring the previously active window.
                    long deadline=Environment.TickCount64+1500;
                    do{
                        if(value.Current.Value==insertion)return new(true,"typed in background");
                        Thread.Sleep(25);
                    }while(Environment.TickCount64<deadline&&attempt.Active);
                    return new(false,"The input did not confirm the full text. Inspect a fresh view before retrying.",true);
                }
                if(kind=="click"){
                    if(element.TryGetCurrentPattern(System.Windows.Automation.InvokePattern.Pattern,out var invoke)){if(!attempt.Begin())return null;attempted=true;((System.Windows.Automation.InvokePattern)invoke).Invoke();return new(true,"clicked in background");}
                    if(element.TryGetCurrentPattern(System.Windows.Automation.SelectionItemPattern.Pattern,out var select)){if(!attempt.Begin())return null;attempted=true;((System.Windows.Automation.SelectionItemPattern)select).Select();return new(true,"selected in background");}
                    if(element.TryGetCurrentPattern(System.Windows.Automation.TogglePattern.Pattern,out var toggle)){if(!attempt.Begin())return null;attempted=true;((System.Windows.Automation.TogglePattern)toggle).Toggle();return new(true,"toggled in background");}
                }
                if(kind=="scroll"&&element.TryGetCurrentPattern(System.Windows.Automation.ScrollPattern.Pattern,out var scrollObject)){
                    var scroll=(System.Windows.Automation.ScrollPattern)scrollObject;if(!scroll.Current.VerticallyScrollable)continue;
                    int amount=command.GetProperty("amount").GetInt32();bool large=Math.Abs(amount)>=360;
                    var direction=amount<0?(large?System.Windows.Automation.ScrollAmount.LargeIncrement:System.Windows.Automation.ScrollAmount.SmallIncrement):(large?System.Windows.Automation.ScrollAmount.LargeDecrement:System.Windows.Automation.ScrollAmount.SmallDecrement);
                    if(!attempt.Begin())return null;attempted=true;scroll.Scroll(System.Windows.Automation.ScrollAmount.NoAmount,direction);
                    return new(true,"scrolled in background");
                }
                if(element.Current.NativeWindowHandle==ticket.Window.ToInt64())break;
            }
        }catch{if(attempted)return new(false,"The control could not confirm its result. Inspect a fresh view before retrying.",true);}
        return null;
    }
    static bool BackgroundAction(Ticket ticket,string kind,JsonElement command){
        if(kind is not ("click" or "type-at" or "scroll"))return false;
        BackgroundResult? result=null;
        if(Interlocked.CompareExchange(ref automationBusy,1,0)==0){
            var attempt=new AutomationAttempt();var data=command.Clone();
            var work=Task.Run(()=>{try{return AutomationAction(ticket,kind,data,attempt);}finally{Volatile.Write(ref automationBusy,0);}});
            if(work.Wait(3500))result=work.Result;
            else if(attempt.Cancel()==1)result=new(false,"That control is still responding. I paused before duplicating the action.");
        }
        if(result!=null){Reply(ticket.Id,result.Ok,result.Message,ticket.Window.ToInt64(),false,result.Retryable);return true;}
        if(kind=="click"){
            var window=ticket.Window;
            for(int depth=0;depth<12;depth++){var local=ticket.Point;ScreenToClient(window,ref local);var child=ChildWindowFromPointEx(window,local,7);if(child==IntPtr.Zero||child==window)break;window=child;}
            var p=ticket.Point;ScreenToClient(window,ref p);var position=new IntPtr((p.Y<<16)|(p.X&0xffff));
            bool sent=PostMessage(window,0x0200,IntPtr.Zero,position)&&PostMessage(window,0x0201,new IntPtr(1),position)&&PostMessage(window,0x0202,IntPtr.Zero,position);
            Reply(ticket.Id,sent,sent?"sent to background control":"The target did not accept background input.",ticket.Window.ToInt64());return true;
        }
        return false;
    }
    static Input Key(ushort key,bool up=false,bool unicode=false)=>new Input{Type=1,Union=new InputUnion{Keyboard=new KeyboardInput{Key=unicode?(ushort)0:key,Scan=unicode?key:(ushort)0,Flags=(up?2u:0u)|(unicode?4u:0u)}}};
    static readonly Dictionary<string,ushort[]> Chords=new(){["ENTER"]=new ushort[]{13},["TAB"]=new ushort[]{9},["ESCAPE"]=new ushort[]{27},["BACKSPACE"]=new ushort[]{8},["DELETE"]=new ushort[]{46},["UP"]=new ushort[]{38},["DOWN"]=new ushort[]{40},["LEFT"]=new ushort[]{37},["RIGHT"]=new ushort[]{39},["HOME"]=new ushort[]{36},["END"]=new ushort[]{35},["PAGEUP"]=new ushort[]{33},["PAGEDOWN"]=new ushort[]{34},["CTRL+A"]=new ushort[]{17,65},["CTRL+C"]=new ushort[]{17,67},["CTRL+V"]=new ushort[]{17,86},["CTRL+Z"]=new ushort[]{17,90},["SHIFT+TAB"]=new ushort[]{16,9}};
    static bool HasKeyboardFocus(System.Windows.Automation.AutomationElement target)
    {
        // A combo box may put focus on its editable child. A foreground window
        // match alone says nothing about which text box will receive the keys.
        var focused=System.Windows.Automation.AutomationElement.FocusedElement;
        for(int depth=0;focused!=null&&depth<16;depth++){
            if(System.Windows.Automation.Automation.Compare(target,focused))return true;
            focused=System.Windows.Automation.TreeWalker.ControlViewWalker.GetParent(focused);
        }
        return false;
    }
    static void Command(JsonElement command)
    {
        string id=command.GetProperty("id").GetString()??"",kind=command.GetProperty("command").GetString()??"";
        if(kind=="browser-tab-target"){
            try{
                var foreground=GetForegroundWindow();GetWindowThreadProcessId(foreground,out uint processId);
                var process=System.Diagnostics.Process.GetProcessById((int)processId).ProcessName;
                if(!new[]{"chrome","msedge","firefox","brave","opera","vivaldi"}.Contains(process.ToLowerInvariant())){Reply(id,false,"The foreground app is not a supported browser.");return;}
                var root=System.Windows.Automation.AutomationElement.FromHandle(foreground);
                var strip=root.FindFirst(System.Windows.Automation.TreeScope.Descendants,new System.Windows.Automation.PropertyCondition(System.Windows.Automation.AutomationElement.ControlTypeProperty,System.Windows.Automation.ControlType.Tab));
                if(strip==null){Reply(id,false,"The browser did not expose its tab strip.");return;}
                var tabs=strip.FindAll(System.Windows.Automation.TreeScope.Descendants,new System.Windows.Automation.PropertyCondition(System.Windows.Automation.AutomationElement.ControlTypeProperty,System.Windows.Automation.ControlType.TabItem));
                if(tabs.Count<2){Reply(id,false,"The last browser tab is left open.");return;}
                foreach(System.Windows.Automation.AutomationElement tab in tabs){
                    if(!tab.TryGetCurrentPattern(System.Windows.Automation.SelectionItemPattern.Pattern,out var pattern)||!((System.Windows.Automation.SelectionItemPattern)pattern).Current.IsSelected)continue;
                    var buttons=tab.FindAll(System.Windows.Automation.TreeScope.Descendants,new System.Windows.Automation.PropertyCondition(System.Windows.Automation.AutomationElement.ControlTypeProperty,System.Windows.Automation.ControlType.Button));
                    foreach(System.Windows.Automation.AutomationElement button in buttons){
                        var info=button.Current;
                        if(info.IsOffscreen||!info.IsEnabled||!System.Text.RegularExpressions.Regex.IsMatch(info.Name??"",@"\b(close|fermer|schließen|cerrar)\b|إغلاق",System.Text.RegularExpressions.RegexOptions.IgnoreCase))continue;
                        var r=info.BoundingRectangle;if(r.IsEmpty||r.Width<1||r.Height<1)continue;
                        Console.WriteLine(JsonSerializer.Serialize(new{type="desktop-input",id,ok=true,window=foreground.ToInt64(),x=(int)(r.X+r.Width/2),y=(int)(r.Y+r.Height/2),tabs=tabs.Count}));return;
                    }
                }
                Reply(id,false,"The selected tab has no verified close button.");
            }catch{Reply(id,false,"The selected tab could not be verified.");}return;
        }
        if(kind=="probe-window"){
            var p=new Point{X=command.GetProperty("x").GetInt32(),Y=command.GetProperty("y").GetInt32()};
            var window=GetAncestor(WindowFromPoint(p),2);
            Console.WriteLine(JsonSerializer.Serialize(new{type="desktop-input",id,ok=true,window=window.ToInt64(),visible=IsWindowVisible(window),transparent=(GetWindowLongPtr(window,-20).ToInt64()&0x20)!=0}));return;
        }
        if(kind=="start-location"){
            try{
                var tray=System.Windows.Automation.AutomationElement.FromHandle(FindWindow("Shell_TrayWnd",null));
                var buttons=tray.FindAll(System.Windows.Automation.TreeScope.Descendants,System.Windows.Automation.Condition.TrueCondition);
                foreach(System.Windows.Automation.AutomationElement element in buttons){
                    var elementInfo=element.Current;
                    if(elementInfo.AutomationId!="StartButton"&&elementInfo.ClassName!="Start"&&!new[]{"Start","ابدأ","Start button"}.Contains(elementInfo.Name))continue;
                    var r=elementInfo.BoundingRectangle;if(r.IsEmpty||r.Width<1||r.Height<1)continue;
                    Console.WriteLine(JsonSerializer.Serialize(new{type="desktop-input",id,ok=true,x=(int)(r.X+r.Width/2),y=(int)(r.Y+r.Height/2),name=elementInfo.Name,automationId=elementInfo.AutomationId,className=elementInfo.ClassName}));return;
                }
                Reply(id,false,"The Windows Start button could not be located.");
            }catch{Reply(id,false,"The taskbar could not be inspected.");}return;
        }
        if(kind=="shell-state"){
            GetWindowThreadProcessId(GetForegroundWindow(),out var pid);string process="";
            try{using var p=System.Diagnostics.Process.GetProcessById((int)pid);process=p.ProcessName;}catch{}
            bool startSelected=false;string windowName="";
            try{
                windowName=System.Windows.Automation.AutomationElement.FromHandle(GetForegroundWindow()).Current.Name;
                var tray=System.Windows.Automation.AutomationElement.FromHandle(FindWindow("Shell_TrayWnd",null));
                var start=tray.FindFirst(System.Windows.Automation.TreeScope.Descendants,new System.Windows.Automation.PropertyCondition(System.Windows.Automation.AutomationElement.AutomationIdProperty,"StartButton"));
                if(start!=null&&start.TryGetCurrentPattern(System.Windows.Automation.TogglePattern.Pattern,out var toggle))startSelected=((System.Windows.Automation.TogglePattern)toggle).Current.ToggleState==System.Windows.Automation.ToggleState.On;
            }catch{}
            Console.WriteLine(JsonSerializer.Serialize(new{type="desktop-input",id,ok=true,startOpen=startSelected||process.Equals("StartMenuExperienceHost",StringComparison.OrdinalIgnoreCase),startSelected,foregroundProcess=process,windowName}));return;
        }
        if(kind=="capture-window"){
            try{
                var window=new IntPtr(command.GetProperty("window").GetInt64());if(!IsWindowVisible(window)||!GetWindowRect(window,out var rect))throw new Exception("The task window is unavailable.");
                int w=rect.Right-rect.Left,h=rect.Bottom-rect.Top;if(w<=0||h<=0||w>12000||h>12000)throw new Exception("The task window has invalid bounds.");
                using var bitmap=new System.Drawing.Bitmap(w,h,System.Drawing.Imaging.PixelFormat.Format24bppRgb);
                bool captured;using(var graphics=System.Drawing.Graphics.FromImage(bitmap)){var dc=graphics.GetHdc();try{captured=PrintWindow(window,dc,2);}finally{graphics.ReleaseHdc(dc);}}
                bool usable=false;if(captured){var samples=new HashSet<int>();for(int y=0;y<h;y+=Math.Max(1,h/25))for(int x=0;x<w;x+=Math.Max(1,w/35))samples.Add(bitmap.GetPixel(x,y).ToArgb());usable=samples.Count>=3;}
                if(!usable){
                    if(GetAncestor(GetForegroundWindow(),2)!=window)throw new Exception("This app cannot provide a background view. Bring its window into view and ask me to continue.");
                    using var graphics=System.Drawing.Graphics.FromImage(bitmap);graphics.CopyFromScreen(new System.Drawing.Point(rect.Left,rect.Top),System.Drawing.Point.Empty,new System.Drawing.Size(w,h),System.Drawing.CopyPixelOperation.SourceCopy);
                }
                double scale=Math.Min(1,1600.0/w);int width=(int)Math.Round(w*scale),height=(int)Math.Round(h*scale);
                using var resized=new System.Drawing.Bitmap(width,height);using(var graphics=System.Drawing.Graphics.FromImage(resized))graphics.DrawImage(bitmap,0,0,width,height);
                var colors=new HashSet<int>();for(int y=0;y<height;y+=Math.Max(1,height/25))for(int x=0;x<width;x+=Math.Max(1,width/35))colors.Add(resized.GetPixel(x,y).ToArgb());
                if(colors.Count<3)throw new Exception("This app did not provide a usable background view. Bring its window into view and ask me to continue.");
                using var bytes=new MemoryStream();resized.Save(bytes,System.Drawing.Imaging.ImageFormat.Png);
                GetWindowThreadProcessId(window,out var pid);string app="";try{app=System.Diagnostics.Process.GetProcessById((int)pid).ProcessName;}catch{}
                Console.WriteLine(JsonSerializer.Serialize(new {type="desktop-input",id,ok=true,window=window.ToInt64(),app,image="data:image/png;base64,"+Convert.ToBase64String(bytes.ToArray()),width,height,bounds=new{x=rect.Left,y=rect.Top,width=w,height=h}}));
            }catch(Exception error){Reply(id,false,error.Message);}return;
        }
        if(kind=="capture"){
            try {
                var monitor=System.Windows.Forms.Screen.AllScreens.FirstOrDefault(s=>s.Bounds.X==command.GetProperty("x").GetInt32()&&s.Bounds.Y==command.GetProperty("y").GetInt32());
                if(monitor==null)throw new Exception("The requested display is no longer available.");
                var bounds=monitor.Bounds;
                if(command.TryGetProperty("taskbarOnly",out var crop)&&crop.GetBoolean())bounds=new System.Drawing.Rectangle(bounds.X,bounds.Bottom-100,bounds.Width,100);
                using var source=new System.Drawing.Bitmap(bounds.Width,bounds.Height,System.Drawing.Imaging.PixelFormat.Format24bppRgb);
                using(var g=System.Drawing.Graphics.FromImage(source))g.CopyFromScreen(bounds.Location,System.Drawing.Point.Empty,bounds.Size,System.Drawing.CopyPixelOperation.SourceCopy);
                double scale=Math.Min(1,1600.0/bounds.Width);int width=(int)Math.Round(bounds.Width*scale),height=(int)Math.Round(bounds.Height*scale);
                using var resized=new System.Drawing.Bitmap(width,height);
                using(var g=System.Drawing.Graphics.FromImage(resized)){g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;g.DrawImage(source,0,0,width,height);}
                using var bytes=new MemoryStream();resized.Save(bytes,System.Drawing.Imaging.ImageFormat.Png);
                Console.WriteLine(JsonSerializer.Serialize(new {type="desktop-input",id,ok=true,image="data:image/png;base64,"+Convert.ToBase64String(bytes.ToArray()),width,height}));
            }catch(Exception error){Reply(id,false,"Screen capture failed: "+error.Message);}
            return;
        }
        if(kind=="cancel"){if(Pending?.Id==id)Pending=null;return;}
        if(kind=="prepare"){
            Pending=null;Excluded.Clear();Overlays.Clear();
            if(command.TryGetProperty("ignoreWindows",out var overlays))foreach(var overlay in overlays.EnumerateArray())Overlays.Add(GetAncestor(new IntPtr(overlay.GetInt64()),2));
            foreach(var pid in command.GetProperty("excludePids").EnumerateArray())Excluded.Add(pid.GetUInt32());
            var point=new Point{X=command.GetProperty("x").GetInt32(),Y=command.GetProperty("y").GetInt32()};
            bool concurrent=command.TryGetProperty("concurrent",out var shared)&&shared.ValueKind==JsonValueKind.True;
            if(!concurrent&&command.TryGetProperty("move",out var move)&&move.GetBoolean()){
                if(new[]{1,2,4}.Any(key=>(GetAsyncKeyState(key)&0x8000)!=0)||!SetCursorPos(point.X,point.Y)){Reply(id,false,"Release the mouse before starting a desktop action.");return;}
            }
            GetCursorPos(out var cursor);
            if(!concurrent&&(Math.Abs(cursor.X-point.X)>8||Math.Abs(cursor.Y-point.Y)>8)){Reply(id,false,"Pointer moved. Try again.");return;}
            IntPtr window=concurrent&&command.TryGetProperty("window",out var targetWindow)?new IntPtr(targetWindow.GetInt64()):Root(point);GetWindowThreadProcessId(window,out uint process);
            if(!GetWindowRect(window,out var bounds)||!IsWindowVisible(window)||point.X<bounds.Left||point.X>=bounds.Right||point.Y<bounds.Top||point.Y>=bounds.Bottom){Reply(id,false,"The task window moved away from that point.");return;}
            if(window==IntPtr.Zero||Excluded.Contains(process)){Reply(id,false,"Point at another app, then try again.");return;}
            if(command.TryGetProperty("onlyPid",out var onlyPid)&&onlyPid.GetUInt32()!=process){Reply(id,false,"The isolated test target is no longer under the pointer.");return;}
            if(command.TryGetProperty("onlyWindow",out var onlyWindow)&&onlyWindow.GetInt64()!=window.ToInt64()){Reply(id,false,"The selected point is outside the isolated test window.",window.ToInt64());return;}
            if(command.TryGetProperty("window",out var expected)&&expected.GetInt64()!=window.ToInt64()){Reply(id,false,"The target window changed. Action cancelled.");return;}
            Pending=new Ticket(id,point,window,Environment.TickCount64,concurrent,bounds);Reply(id,true,"prepared",window.ToInt64());return;
        }
        if(!new[]{"click","type","type-at","key","scroll"}.Contains(kind)||Pending?.Id!=id){Reply(id,false,"That action is no longer pending.");return;}
        var ticket=Pending;Pending=null; // Consume before injecting: replay cannot double-click.
        if(Environment.TickCount64-ticket.At>20000){Reply(id,false,"The click expired. Try again.");return;}
        GetCursorPos(out var current);
        if(!ticket.Concurrent&&(Math.Abs(current.X-ticket.Point.X)>8||Math.Abs(current.Y-ticket.Point.Y)>8)){Reply(id,false,"Pointer moved. Click cancelled.");return;}
        if(!ticket.Concurrent&&Root(ticket.Point)!=ticket.Window){Reply(id,false,"The window at that point changed. Click cancelled.");return;}
        if(ticket.Concurrent){
            if(!GetWindowRect(ticket.Window,out var now)||!IsWindowVisible(ticket.Window)||now.Left!=ticket.Bounds.Left||now.Top!=ticket.Bounds.Top||now.Right!=ticket.Bounds.Right||now.Bottom!=ticket.Bounds.Bottom){Reply(id,false,"The task window changed its position. A fresh view is needed.");return;}
            if(DryRun){Reply(id,true,"dry-run");return;}
            var previousForeground=GetForegroundWindow();
            if(BackgroundAction(ticket,kind,command)){
                if(previousForeground!=ticket.Window&&GetForegroundWindow()==ticket.Window)SetForegroundWindow(previousForeground);
                foreach(var overlay in Overlays)if(IsWindowVisible(overlay))SetWindowPos(overlay,new IntPtr(-1),0,0,0,0,0x0013);
                return;
            }
            if(new[]{1,2,4,16,17,18,91,92}.Any(key=>(GetAsyncKeyState(key)&0x8000)!=0)){Reply(id,false,"Waiting for a free input moment.",ticket.Window.ToInt64(),true);return;}
        }
        var originalForeground=GetForegroundWindow();
        bool keyboardQueued=false;
        try{
        if(new[]{1,2,4,16,17,18,91,92}.Any(key=>(GetAsyncKeyState(key)&0x8000)!=0)){Reply(id,false,"Release the shortcut keys, then try again.");return;}
        if(DryRun){Reply(id,true,"dry-run");return;}
        if(kind=="type-at"){
            var text=command.GetProperty("text").GetString()??"";
            if(text.Length==0||text.Length>4000||text.Any(c=>char.IsControl(c)&&c!='\n'&&c!='\r'&&c!='\t')){Reply(id,false,"Invalid typing text.");return;}
            bool focused=false;
            try{
                var element=ticket.Concurrent?null:System.Windows.Automation.AutomationElement.FromPoint(new System.Windows.Point(ticket.Point.X,ticket.Point.Y));
                if(element?.Current.IsPassword==true){Reply(id,false,"I will not type into a private input.");return;}
                SetForegroundWindow(ticket.Window);
                // A page-wide Document can contain several editors. Use the
                // actual point there instead of leaving an old editor focused.
                if(element!=null&&element.Current.IsEnabled&&element.Current.IsKeyboardFocusable&&new[]{System.Windows.Automation.ControlType.Edit,System.Windows.Automation.ControlType.ComboBox}.Contains(element.Current.ControlType)){
                    element.SetFocus();focused=GetAncestor(GetForegroundWindow(),2)==ticket.Window&&HasKeyboardFocus(element);
                }
            }catch{ /* Some apps expose no editable automation element; focus the validated point. */ }
            if(!focused){
                if(!SetCursorPos(ticket.Point.X,ticket.Point.Y)){Reply(id,false,"Windows could not position the pointer.");return;}
                var focusClick=new[]{new Input{Union=new InputUnion{Mouse=new MouseInput{Flags=0x0002}}},new Input{Union=new InputUnion{Mouse=new MouseInput{Flags=0x0004}}}};
                uint clicked=SendInput(2,focusClick,Marshal.SizeOf<Input>());
                if(clicked==1)SendInput(1,new[]{focusClick[1]},Marshal.SizeOf<Input>());
                if(clicked!=2){Reply(id,false,"Windows blocked focusing that input.");return;}
            }
            for(int attempt=0;attempt<15&&GetAncestor(GetForegroundWindow(),2)!=ticket.Window;attempt++)Thread.Sleep(10);
            // Raising the target must not cover the companion. NOACTIVATE keeps
            // keyboard focus in the textbox while restoring only the overlay.
            foreach(var overlay in Overlays)if(IsWindowVisible(overlay))SetWindowPos(overlay,new IntPtr(-1),0,0,0,0,0x0013);
        }
        if(kind=="type"||kind=="type-at"||kind=="key"){
            if(kind=="key"&&ticket.Concurrent)SetForegroundWindow(ticket.Window);
            if(GetAncestor(GetForegroundWindow(),2)!=ticket.Window){Reply(id,false,"Windows could not activate that input. Click its app once and retry.");return;}
            if(!ReadAutomation(()=>System.Windows.Automation.AutomationElement.FocusedElement?.Current.IsPassword,out bool? privateInput)){Reply(id,false,"The focused input could not be checked.");return;}
            if(privateInput==true){Reply(id,false,"I will not type into a private input.");return;}
            var keys=new List<Input>();
            if(kind=="type"||kind=="type-at"){
                var value=command.GetProperty("text").GetString()??"";
                if(value.Length==0||value.Length>4000||value.Any(c=>char.IsControl(c)&&c!='\n'&&c!='\r'&&c!='\t')){Reply(id,false,"Invalid typing text.");return;}
                if(command.TryGetProperty("replace",out var replace)&&replace.ValueKind==JsonValueKind.True){keys.Add(Key(17));keys.Add(Key(65));keys.Add(Key(65,true));keys.Add(Key(17,true));}
                foreach(char c in value){keys.Add(Key(c,false,true));keys.Add(Key(c,true,true));}
            }else{
                var name=command.GetProperty("key").GetString()??"";
                if(!Chords.TryGetValue(name,out var chord)){Reply(id,false,"Unsupported keyboard shortcut.");return;}
                foreach(var key in chord)keys.Add(Key(key));foreach(var key in chord.Reverse())keys.Add(Key(key,true));
            }
            var batch=keys.ToArray();uint sentKeys=0;
            // Bound each burst so long Unicode text cannot flood a browser's
            // input queue. Preserve order and never retry an already sent prefix.
            for(int offset=0;offset<batch.Length;offset+=64){
                if(GetAncestor(GetForegroundWindow(),2)!=ticket.Window)break;
                var burst=batch.Skip(offset).Take(64).ToArray();
                uint burstSent=SendInput((uint)burst.Length,burst,Marshal.SizeOf<Input>());
                sentKeys+=burstSent;
                if(burstSent!=burst.Length)break;
                if(offset+burst.Length<batch.Length)Thread.Sleep(1);
            }
            // SendInput confirms insertion into the system queue, not delivery
            // to the editor. Restoring another app's focus here can split the
            // text between windows or discard its tail. Foreground keyboard
            // input must leave its target active while Windows drains the queue.
            // Background ValuePattern actions above still preserve user focus.
            keyboardQueued=sentKeys>0;
            if(sentKeys!=(uint)batch.Length&&kind=="key"){
                var releases=batch.Where(input=>(input.Union.Keyboard.Flags&2)!=0).ToArray();SendInput((uint)releases.Length,releases,Marshal.SizeOf<Input>());
            }
            Reply(id,sentKeys==batch.Length,sentKeys==batch.Length?"typed":"Windows blocked the keyboard action.",ticket.Window.ToInt64());return;
        }
        if(kind=="scroll"){
            int amount=Math.Clamp(command.GetProperty("amount").GetInt32(),-720,720);
            // Custom canvases often ignore posted wheel messages. Deliver one
            // real wheel event at the validated pane, then immediately restore
            // the person's pointer. UIA scroll controls never need this path.
            bool hoverScroll=WheelRouting(0x201C,0,out uint routing,0)&&routing==2&&Root(ticket.Point)==ticket.Window;
            if(!hoverScroll&&GetAncestor(GetForegroundWindow(),2)!=ticket.Window){SetForegroundWindow(ticket.Window);if(GetAncestor(GetForegroundWindow(),2)!=ticket.Window){Reply(id,false,"Waiting for the task window to accept a scroll.",ticket.Window.ToInt64(),true);return;}}
            if(!SetCursorPos(ticket.Point.X,ticket.Point.Y)){Reply(id,false,"Windows could not target that scroll pane.");return;}
            foreach(var overlay in Overlays)if(IsWindowVisible(overlay))SetWindowPos(overlay,new IntPtr(-1),0,0,0,0,0x0013);
            var wheel=new[]{new Input{Union=new InputUnion{Mouse=new MouseInput{Data=unchecked((uint)amount),Flags=0x0800}}}};
            var scrolled=SendInput(1,wheel,Marshal.SizeOf<Input>())==1;
            Reply(id,scrolled,scrolled?"scrolled":"Windows blocked scrolling in that pane.",ticket.Window.ToInt64());return;
        }
        if(!SetCursorPos(ticket.Point.X,ticket.Point.Y)){Reply(id,false,"Windows could not position the pointer.");return;}
        var inputs=new[]{new Input{Union=new InputUnion{Mouse=new MouseInput{Flags=0x0002}}},new Input{Union=new InputUnion{Mouse=new MouseInput{Flags=0x0004}}}};
        uint sent=SendInput(2,inputs,Marshal.SizeOf<Input>());
        if(sent==1)SendInput(1,new[]{inputs[1]},Marshal.SizeOf<Input>());
        Reply(id,sent==2,sent==2?"clicked":"Windows blocked the click. The target may be running as administrator.",ticket.Window.ToInt64());
        }finally{
            if(ticket.Concurrent){
                GetCursorPos(out var after);if(Math.Abs(after.X-ticket.Point.X)<=3&&Math.Abs(after.Y-ticket.Point.Y)<=3)SetCursorPos(current.X,current.Y);
                if(!keyboardQueued&&originalForeground!=ticket.Window&&GetForegroundWindow()==ticket.Window)SetForegroundWindow(originalForeground);
                foreach(var overlay in Overlays)if(IsWindowVisible(overlay))SetWindowPos(overlay,new IntPtr(-1),0,0,0,0,0x0013);
            }
        }
    }
}
