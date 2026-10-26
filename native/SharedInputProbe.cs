using System.Text.Json;
using Forms=System.Windows.Forms;

// Disposable native controls for checking background input without user apps.
internal static class SharedInputProbe
{
    public static void RunLearning(){
        using var form=new Forms.Form{Text="Disposable VRoid practice",FormBorderStyle=Forms.FormBorderStyle.None,StartPosition=Forms.FormStartPosition.Manual,Bounds=new System.Drawing.Rectangle(180,90,840,880),BackColor=System.Drawing.Color.FromArgb(28,26,42),ForeColor=System.Drawing.Color.White,Font=new System.Drawing.Font("Segoe UI",18)};
        form.Controls.Add(new Forms.Label{Text="VRoid Studio · practice window",Bounds=new System.Drawing.Rectangle(35,25,760,45)});
        var tab=new Forms.Button{Text="Hairstyle",Bounds=new System.Drawing.Rectangle(35,85,230,55),ForeColor=System.Drawing.Color.Black};form.Controls.Add(tab);
        var panel=new Forms.Panel{Bounds=new System.Drawing.Rectangle(35,160,760,670),Visible=false};form.Controls.Add(panel);
        panel.Controls.Add(new Forms.Label{Text="Hairstyle Sets · choose a preset",Bounds=new System.Drawing.Rectangle(0,0,720,45)});
        var list=new Forms.ListBox{Bounds=new System.Drawing.Rectangle(0,65,700,310),IntegralHeight=false,Font=new System.Drawing.Font("Segoe UI",21)};
        for(int i=0;i<28;i++)list.Items.Add(i==27?"Moon Bob":"Hair "+(i+1));panel.Controls.Add(list);
        var selected=new Forms.Label{Text="Selected: none",Bounds=new System.Drawing.Rectangle(0,395,720,45)};panel.Controls.Add(selected);
        panel.Controls.Add(new Forms.Label{Text="Main Color",Bounds=new System.Drawing.Rectangle(0,460,500,45)});
        panel.Controls.Add(new Forms.Label{Text="#",Bounds=new System.Drawing.Rectangle(0,520,45,50)});
        var color=new Forms.TextBox{Text="#ABCDEF",Bounds=new System.Drawing.Rectangle(50,520,300,50)};panel.Controls.Add(color);
        tab.Click+=(_,_)=>panel.Visible=true;list.SelectedIndexChanged+=(_,_)=>selected.Text="Selected: "+(list.SelectedItem?.ToString()??"none");
        form.Shown+=(_,_)=>Console.WriteLine(JsonSerializer.Serialize(new{type="probe-ready",window=form.Handle.ToInt64(),bounds=new{x=form.Left,y=form.Top,width=form.Width,height=form.Height}}));
        using var timer=new Forms.Timer{Interval=120};string previous="";int ticks=0;
        timer.Tick+=(_,_)=>{var state=JsonSerializer.Serialize(new{type="probe-state",selected=list.SelectedItem?.ToString()??"",color=color.Text,scrollTop=list.TopIndex,tab=panel.Visible});if(state!=previous){Console.WriteLine(state);previous=state;}if(++ticks>2500)form.Close();};timer.Start();Forms.Application.Run(form);
    }
    public static void Run(){
        using var form=new Forms.Form{Text="Companion background input check",StartPosition=Forms.FormStartPosition.Manual,Bounds=new System.Drawing.Rectangle(200,160,440,520)};
        var button=new Forms.Button{Text="Choose this look",Bounds=new System.Drawing.Rectangle(30,25,300,45)};
        var input=new Forms.TextBox{Text="##ABCDEF",Bounds=new System.Drawing.Rectangle(30,90,300,30)};
        var list=new Forms.ListBox{Bounds=new System.Drawing.Rectangle(30,150,300,260),IntegralHeight=false};
        for(int i=0;i<100;i++)list.Items.Add("Outfit "+(i+1));
        form.Controls.AddRange(new Forms.Control[]{button,input,list});int clicks=0;button.Click+=(_,_)=>clicks++;
        using var other=new Forms.Form{Text="Other app placeholder",StartPosition=Forms.FormStartPosition.Manual,Bounds=new System.Drawing.Rectangle(700,180,280,160)};
        other.Controls.Add(new Forms.TextBox{Text="User keeps working here",Dock=Forms.DockStyle.Top});
        form.Shown+=(_,_)=>{
            other.Show();other.Activate();
            object Point(Forms.Control c){var p=c.PointToScreen(new System.Drawing.Point(c.Width/2,c.Height/2));return new{x=p.X,y=p.Y};}
            Console.WriteLine(JsonSerializer.Serialize(new{type="probe-ready",window=form.Handle.ToInt64(),other=other.Handle.ToInt64(),button=Point(button),input=Point(input),list=Point(list)}));
        };
        using var timer=new Forms.Timer{Interval=150};string previous="";int ticks=0;
        timer.Tick+=(_,_)=>{var state=JsonSerializer.Serialize(new{type="probe-state",clicks,text=input.Text,top=list.TopIndex});if(state!=previous){Console.WriteLine(state);previous=state;}if(++ticks>400)form.Close();};timer.Start();
        Forms.Application.Run(form);
    }
}
