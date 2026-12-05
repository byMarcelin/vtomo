using System.Text.Json;
using Forms=System.Windows.Forms;

// A disposable editor without UI Automation ValuePattern, exercising SendInput.
internal static class TypingProbe
{
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(uint process);
    sealed class Editor : Forms.Control
    {
        bool selected;
        public Editor(){SetStyle(Forms.ControlStyles.Selectable,true);TabStop=true;}
        protected override bool IsInputKey(Forms.Keys key)=>true;
        protected override void OnMouseDown(Forms.MouseEventArgs e){Focus();base.OnMouseDown(e);}
        protected override void OnKeyDown(Forms.KeyEventArgs e){if(e.Control&&e.KeyCode==Forms.Keys.A){selected=true;e.SuppressKeyPress=true;}base.OnKeyDown(e);}
        protected override void OnKeyPress(Forms.KeyPressEventArgs e){
            // Make the focus race reproducible even on a fast machine.
            Thread.SpinWait(10000);
            if(selected){Text="";selected=false;}
            Text+=e.KeyChar;e.Handled=true;base.OnKeyPress(e);
        }
    }
    public static void Run(){
        using var target=new Forms.Form{Text="Vtomo disposable typing target",TopMost=true,StartPosition=Forms.FormStartPosition.Manual,Bounds=new System.Drawing.Rectangle(180,180,460,220)};
        var editor=new Editor{Bounds=new System.Drawing.Rectangle(20,30,400,100),BackColor=System.Drawing.Color.White};target.Controls.Add(editor);
        using var other=new Forms.Form{Text="Vtomo disposable original focus",TopMost=true,StartPosition=Forms.FormStartPosition.Manual,Bounds=new System.Drawing.Rectangle(700,180,340,180)};
        var otherEditor=new Forms.TextBox{Dock=Forms.DockStyle.Top};other.Controls.Add(otherEditor);
        void Ready(){if(uint.TryParse(Environment.GetEnvironmentVariable("VTOMO_TEST_HELPER_PID"),out var pid))AllowSetForegroundWindow(pid);var p=editor.PointToScreen(new System.Drawing.Point(40,30));var o=otherEditor.PointToScreen(new System.Drawing.Point(30,10));Console.WriteLine(JsonSerializer.Serialize(new{type="probe-ready",window=target.Handle.ToInt64(),x=p.X,y=p.Y,otherX=o.X,otherY=o.Y}));}
        target.Shown+=(_,_)=>{other.Show();other.Activate();otherEditor.Focus();Ready();};
        Task.Run(()=>{string? line;while((line=Console.ReadLine())!=null){var command=line;target.BeginInvoke(()=>{
            if(command=="reset"){editor.Text="";otherEditor.Text="";other.Activate();otherEditor.Focus();Ready();}
            else if(command=="read")Console.WriteLine(JsonSerializer.Serialize(new{type="probe-state",text=editor.Text,other=otherEditor.Text}));
            else if(command=="quit")target.Close();
        });}});
        Forms.Application.Run(target);
    }
}
