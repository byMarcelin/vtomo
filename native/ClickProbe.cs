using System.Runtime.InteropServices;
using System.Text.Json;
using Forms=System.Windows.Forms;

// A disposable, app-owned target for end-to-end input checks. Never targets user apps.
internal static class ClickProbe
{
    [StructLayout(LayoutKind.Sequential)] struct Point { public int X,Y; }
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
    public static void Run()
    {
        GetCursorPos(out var point);
        using var form=new Forms.Form {Text="Marcy click test",FormBorderStyle=Forms.FormBorderStyle.None,StartPosition=Forms.FormStartPosition.Manual,Bounds=new System.Drawing.Rectangle(point.X-60,point.Y-25,120,100),TopMost=true,ShowInTaskbar=false};
        var button=new Forms.Button {Dock=Forms.DockStyle.Top,Height=50,Text="Marcy click test"};form.Controls.Add(button);
        var input=new Forms.TextBox{Dock=Forms.DockStyle.Bottom};form.Controls.Add(input);
        int count=0;
        button.Click+=(_,_)=>{Console.WriteLine(JsonSerializer.Serialize(new {type="probe-click",count=++count}));input.Focus();};
        input.TextChanged+=(_,_)=>{if(input.Text=="Marcy test")Console.WriteLine(JsonSerializer.Serialize(new {type="probe-typed",matchesExpected=true}));};
        form.Shown+=(_,_)=>Console.WriteLine(JsonSerializer.Serialize(new {type="probe-ready"}));
        using var timer=new Forms.Timer {Interval=20000};timer.Tick+=(_,_)=>form.Close();timer.Start();
        Forms.Application.Run(form);
    }
}
