using System;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace SkinEditor
{
    internal static class L10n
    {
        public static string Lang = "zh";

        public static string Get(string key)
        {
            switch (Lang)
            {
                case "en":
                    switch (key)
                    {
                        case "title": return "Skin Editor";
                        case "head": return "Skin Editor is open in your browser";
                        case "hint": return "Keep this window open while editing.\nClosing it stops the server.";
                        case "open": return "Open browser again";
                        case "quit": return "Quit";
                        case "ver": return "v1.1.1 · Created by DeepSeek · MIT licensed";
                    }
                    break;
                case "ja":
                    switch (key)
                    {
                        case "title": return "スキンエディター";
                        case "head": return "スキンエディターをブラウザで開きました";
                        case "hint": return "編集中はこのウィンドウを開いたままにしてください。\n閉じると停止します。";
                        case "open": return "ブラウザで再度開く";
                        case "quit": return "終了";
                        case "ver": return "v1.1.1 · DeepSeek 制作 · MIT ライセンス";
                    }
                    break;
            }

            switch (key)
            {
                case "title": return "皮肤编辑器";
                case "head": return "皮肤编辑器已在浏览器中打开";
                case "hint": return "编辑时请保持本窗口开启；\n关闭窗口即停止服务。";
                case "open": return "再次打开浏览器";
                case "quit": return "退出";
                case "ver": return "v1.1.1 · 由 DeepSeek 创作 · MIT 开源";
                default: return key;
            }
        }
    }

    internal static class Program
    {
        private static byte[] Html;
        private static string _url;

        [STAThread]
        private static void Main(string[] args)
        {
            bool noOpen = false;
            bool noBrowser = false;
            int fixedPort = 0;
            string forcedLang = null;
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--no-open") noOpen = true;
                else if (args[i] == "--no-browser") noBrowser = true;
                else if (args[i] == "--port" && i + 1 < args.Length) int.TryParse(args[++i], out fixedPort);
                else if (args[i] == "--lang" && i + 1 < args.Length) forcedLang = args[++i];
            }

            string sys = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
            L10n.Lang = forcedLang ?? (sys == "zh" ? "zh" : (sys == "ja" ? "ja" : "en"));

            Html = LoadResource("SkinEditor.index.html");

            TcpListener listener = new TcpListener(IPAddress.Loopback, fixedPort);
            listener.Start();
            int port = ((IPEndPoint)listener.LocalEndpoint).Port;
            _url = "http://127.0.0.1:" + port + "/";

            Thread server = new Thread(delegate() { ServeLoop(listener); });
            server.IsBackground = true;
            server.Start();

            if (noOpen)
            {
                Thread.Sleep(Timeout.Infinite);
                return;
            }

            if (!noBrowser) OpenBrowser();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new LauncherForm(_url));
        }

        private static byte[] LoadResource(string name)
        {
            using (Stream s = typeof(Program).Assembly.GetManifestResourceStream(name))
            {
                if (s == null) return Encoding.UTF8.GetBytes("<h1>resource missing</h1>");
                using (MemoryStream ms = new MemoryStream())
                {
                    byte[] buffer = new byte[81920];
                    int n;
                    while ((n = s.Read(buffer, 0, buffer.Length)) > 0) ms.Write(buffer, 0, n);
                    return ms.ToArray();
                }
            }
        }

        private static void OpenBrowser()
        {
            try { Process.Start(_url); } catch { }
        }

        private static void ServeLoop(TcpListener listener)
        {
            while (true)
            {
                try
                {
                    TcpClient client = listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(delegate(object state) { Handle((TcpClient)state); }, client);
                }
                catch
                {
                    Thread.Sleep(100);
                }
            }
        }

        private static void Handle(TcpClient client)
        {
            try
            {
                using (client)
                using (NetworkStream stream = client.GetStream())
                {
                    stream.ReadTimeout = 5000;
                    string requestLine = ReadLine(stream);
                    string line;
                    do { line = ReadLine(stream); } while (!string.IsNullOrEmpty(line));

                    string path = "/";
                    if (!string.IsNullOrEmpty(requestLine))
                    {
                        string[] parts = requestLine.Split(' ');
                        if (parts.Length > 1) path = parts[1];
                    }

                    byte[] body;
                    string status;
                    string type = "text/html; charset=utf-8";

                    if (path == "/" || path == "/index.html" || path.StartsWith("/?"))
                    {
                        body = Html;
                        status = "200 OK";
                    }
                    else if (path == "/favicon.ico")
                    {
                        body = new byte[0];
                        status = "204 No Content";
                    }
                    else
                    {
                        body = Encoding.UTF8.GetBytes("Not found");
                        status = "404 Not Found";
                        type = "text/plain; charset=utf-8";
                    }

                    StringBuilder head = new StringBuilder();
                    head.Append("HTTP/1.1 ").Append(status).Append("\r\n");
                    head.Append("Content-Type: ").Append(type).Append("\r\n");
                    head.Append("Content-Length: ").Append(body.Length).Append("\r\n");
                    head.Append("Cache-Control: no-store\r\n");
                    head.Append("Connection: close\r\n\r\n");
                    byte[] headBytes = Encoding.ASCII.GetBytes(head.ToString());
                    stream.Write(headBytes, 0, headBytes.Length);
                    if (body.Length > 0) stream.Write(body, 0, body.Length);
                    stream.Flush();
                }
            }
            catch
            {
            }
        }

        private static string ReadLine(Stream stream)
        {
            StringBuilder sb = new StringBuilder();
            int b;
            while ((b = stream.ReadByte()) != -1)
            {
                if (b == '\n') break;
                if (b != '\r') sb.Append((char)b);
                if (sb.Length > 4096) break;
            }
            return sb.ToString();
        }
    }

    internal sealed class LauncherForm : Form
    {
        private readonly string _url;
        private readonly Label _head;
        private readonly Label _hint;
        private readonly Label _ver;
        private readonly Button _open;
        private readonly Button _quit;

        public LauncherForm(string url)
        {
            _url = url;
            Text = L10n.Get("title");
            ClientSize = new Size(440, 252);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(23, 27, 35);
            ForeColor = Color.FromArgb(232, 236, 244);
            Font = new Font("Microsoft YaHei", 9.5f);

            _head = new Label();
            _head.Font = new Font("Microsoft YaHei", 12f, FontStyle.Bold);
            _head.AutoSize = true;
            _head.Location = new Point(20, 18);
            Controls.Add(_head);

            Label status = new Label();
            status.Text = url;
            status.AutoSize = true;
            status.ForeColor = Color.FromArgb(139, 149, 167);
            status.Location = new Point(22, 52);
            Controls.Add(status);

            _hint = new Label();
            _hint.AutoSize = false;
            _hint.Size = new Size(396, 36);
            _hint.ForeColor = Color.FromArgb(139, 149, 167);
            _hint.Location = new Point(22, 78);
            Controls.Add(_hint);

            _ver = new Label();
            _ver.AutoSize = true;
            _ver.ForeColor = Color.FromArgb(139, 149, 167);
            _ver.Location = new Point(22, 114);
            Controls.Add(_ver);

            _open = new Button();
            _open.Size = new Size(150, 32);
            _open.Location = new Point(22, 142);
            _open.Click += delegate { try { Process.Start(_url); } catch { } };
            Controls.Add(_open);

            _quit = new Button();
            _quit.Size = new Size(90, 32);
            _quit.Location = new Point(182, 142);
            _quit.Click += delegate { Close(); };
            Controls.Add(_quit);

            AddLangButton("中文", 22, 62, "zh");
            AddLangButton("English", 90, 76, "en");
            AddLangButton("日本語", 172, 70, "ja");

            ApplyLang();
        }

        private void AddLangButton(string text, int x, int width, string lang)
        {
            Button b = new Button();
            b.Text = text;
            b.Size = new Size(width, 26);
            b.Location = new Point(x, 196);
            b.FlatStyle = FlatStyle.Flat;
            b.ForeColor = Color.FromArgb(200, 210, 226);
            b.BackColor = Color.FromArgb(35, 42, 54);
            b.Click += delegate
            {
                L10n.Lang = lang;
                ApplyLang();
            };
            Controls.Add(b);
        }

        private void ApplyLang()
        {
            Text = L10n.Get("title");
            _head.Text = L10n.Get("head");
            _hint.Text = L10n.Get("hint");
            _ver.Text = L10n.Get("ver");
            _open.Text = L10n.Get("open");
            _quit.Text = L10n.Get("quit");
        }
    }
}
