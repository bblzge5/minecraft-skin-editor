using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace SkinEditor
{
    internal static class Program
    {
        private static byte[] Html;
        private static string _url;

        [STAThread]
        private static void Main(string[] args)
        {
            bool noOpen = false;
            int fixedPort = 0;
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--no-open") noOpen = true;
                else if (args[i] == "--port" && i + 1 < args.Length) int.TryParse(args[++i], out fixedPort);
            }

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

            OpenBrowser();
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
        private readonly Label _status;

        public LauncherForm(string url)
        {
            _url = url;
            Text = "皮肤编辑器";
            ClientSize = new Size(420, 178);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(23, 27, 35);
            ForeColor = Color.FromArgb(232, 236, 244);
            Font = new Font("Microsoft YaHei", 9.5f);

            Label title = new Label();
            title.Text = "皮肤编辑器已在浏览器中打开";
            title.Font = new Font("Microsoft YaHei", 12f, FontStyle.Bold);
            title.AutoSize = true;
            title.Location = new Point(20, 18);
            Controls.Add(title);

            _status = new Label();
            _status.Text = url;
            _status.AutoSize = true;
            _status.ForeColor = Color.FromArgb(139, 149, 167);
            _status.Location = new Point(22, 52);
            Controls.Add(_status);

            Label hint = new Label();
            hint.Text = "编辑时请保持本窗口开启；关闭窗口即停止服务。";
            hint.AutoSize = true;
            hint.ForeColor = Color.FromArgb(139, 149, 167);
            hint.Location = new Point(22, 78);
            Controls.Add(hint);

            Label ver = new Label();
            ver.Text = "v1.1.0 ? ? DeepSeek ?? ? MIT ??";
            ver.AutoSize = true;
            ver.ForeColor = Color.FromArgb(139, 149, 167);
            ver.Location = new Point(22, 96);
            Controls.Add(ver);

            Button open = new Button();
            open.Text = "再次打开浏览器";
            open.Size = new Size(130, 32);
            open.Location = new Point(22, 118);
            open.Click += delegate { try { Process.Start(_url); } catch { } };
            Controls.Add(open);

            Button quit = new Button();
            quit.Text = "退出";
            quit.Size = new Size(90, 32);
            quit.Location = new Point(164, 118);
            quit.Click += delegate { Close(); };
            Controls.Add(quit);
        }
    }
}
