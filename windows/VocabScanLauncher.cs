using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("VocabScan")]
[assembly: AssemblyDescription("Englisch-Vokabeltrainer Desktop-App")]
[assembly: AssemblyProduct("VocabScan")]
[assembly: AssemblyVersion("1.1.0.0")]
[assembly: AssemblyFileVersion("1.1.0.0")]

namespace VocabScanDesktop
{
    internal static class Program
    {
        private const int PreferredPort = 18765;
        private static readonly Dictionary<string, byte[]> Assets = new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);
        private static readonly List<TcpListener> Listeners = new List<TcpListener>();

        private static volatile bool _running = true;
        private static long _lastActivityUtcTicks = DateTime.UtcNow.Ticks;
        private static long _byeReceivedUtcTicks = 0;
        private static volatile bool _clientEverConnected = false;
        private static volatile bool _forceExit = false;

        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool headlessTest = false;
            foreach (string a in args)
            {
                if (string.Equals(a, "--self-test", StringComparison.OrdinalIgnoreCase))
                {
                    headlessTest = true;
                }
            }

            LoadEmbeddedAssets();

            // Check if VocabScan is already running on PreferredPort
            if (!headlessTest && IsExistingVocabScanRunning(PreferredPort))
            {
                LaunchAppWindow("http://127.0.0.1:" + PreferredPort + "/");
                return;
            }

            int port = StartEmbeddedServer();
            if (port < 0)
            {
                MessageBox.Show(
                    "VocabScan konnte keinen lokalen Port öffnen. Bitte prüfe deine Firewall-Einstellungen.",
                    "VocabScan",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            string url = "http://127.0.0.1:" + port + "/";

            if (headlessTest)
            {
                try
                {
                    using (var client = new WebClient())
                    {
                        string html = client.DownloadString(url + "index.html");
                        string appJs = client.DownloadString(url + "js/app.js");
                        string ping = client.DownloadString(url + "__vocabscan_ping");
                        string hb = client.DownloadString(url + "__vocabscan_heartbeat");
                        if (html.Contains("VocabScan") && appJs.Contains("renderDashboard") && ping == "VOCABSCAN_OK" && hb == "OK")
                        {
                            Console.WriteLine("SELF_TEST_OK port=" + port + " assets=" + Assets.Count);
                            StopServer();
                            Environment.Exit(0);
                        }
                    }
                }
                catch (Exception ex)
                {
                    Console.Error.WriteLine("SELF_TEST_FAIL " + ex.Message);
                    StopServer();
                    Environment.Exit(1);
                }
                StopServer();
                Environment.Exit(1);
            }

            // Launch app window and keep server running cleanly via tray + heartbeat watchdog
            LaunchAppWindow(url);
            RunTrayAndWatchdog(url);
            StopServer();
        }

        private static void RunTrayAndWatchdog(string url)
        {
            using (var tray = new NotifyIcon())
            {
                try
                {
                    tray.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath) ?? SystemIcons.Application;
                }
                catch
                {
                    tray.Icon = SystemIcons.Application;
                }

                tray.Text = "VocabScan — Englisch-Vokabeltrainer";
                tray.Visible = true;

                var menu = new ContextMenuStrip();
                menu.Items.Add("VocabScan öffnen", null, (s, e) => LaunchAppWindow(url));
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add("Beenden", null, (s, e) =>
                {
                    _forceExit = true;
                    Application.ExitThread();
                });
                tray.ContextMenuStrip = menu;
                tray.DoubleClick += (s, e) => LaunchAppWindow(url);

                var timer = new System.Windows.Forms.Timer { Interval = 1500 };
                DateTime startedAt = DateTime.UtcNow;

                timer.Tick += (s, e) =>
                {
                    if (_forceExit)
                    {
                        timer.Stop();
                        tray.Visible = false;
                        Application.ExitThread();
                        return;
                    }

                    DateTime now = DateTime.UtcNow;
                    DateTime lastAct = new DateTime(Interlocked.Read(ref _lastActivityUtcTicks), DateTimeKind.Utc);
                    long byeTicks = Interlocked.Read(ref _byeReceivedUtcTicks);

                    // Clean auto-shutdown 4 seconds after the user closed the app window (survives F5 reload!)
                    if (byeTicks > 0)
                    {
                        DateTime byeTime = new DateTime(byeTicks, DateTimeKind.Utc);
                        if ((now - byeTime).TotalSeconds >= 4.0 && lastAct <= byeTime)
                        {
                            timer.Stop();
                            tray.Visible = false;
                            Application.ExitThread();
                            return;
                        }
                    }

                    // Fallback watchdog if browser window crashed/closed without firing pagehide
                    if (_clientEverConnected && (now - lastAct).TotalSeconds >= 20.0)
                    {
                        timer.Stop();
                        tray.Visible = false;
                        Application.ExitThread();
                        return;
                    }

                    // Safety timeout if browser never opened after 90 seconds
                    if (!_clientEverConnected && (now - startedAt).TotalSeconds >= 90.0)
                    {
                        timer.Stop();
                        tray.Visible = false;
                        Application.ExitThread();
                    }
                };

                timer.Start();
                Application.Run();
                timer.Stop();
                tray.Visible = false;
            }
        }

        private static void LoadEmbeddedAssets()
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            foreach (string resName in asm.GetManifestResourceNames())
            {
                using (Stream s = asm.GetManifestResourceStream(resName))
                {
                    if (s == null) continue;
                    using (var ms = new MemoryStream())
                    {
                        s.CopyTo(ms);
                        string route = resName.Replace('\\', '/');
                        if (!route.StartsWith("/")) route = "/" + route;
                        Assets[route] = ms.ToArray();
                    }
                }
            }
        }

        private static bool IsExistingVocabScanRunning(int port)
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/__vocabscan_ping");
                req.Timeout = 500;
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var sr = new StreamReader(resp.GetResponseStream()))
                {
                    return sr.ReadToEnd().Trim() == "VOCABSCAN_OK";
                }
            }
            catch
            {
                return false;
            }
        }

        private static int StartEmbeddedServer()
        {
            for (int port = PreferredPort; port < PreferredPort + 35; port++)
            {
                TcpListener v4 = null;
                TcpListener v6 = null;
                try
                {
                    v4 = new TcpListener(IPAddress.Loopback, port);
                    v4.Start();
                    Listeners.Add(v4);

                    // Also bind IPv6 loopback [::1] so both "localhost" and "127.0.0.1" work reliably
                    try
                    {
                        v6 = new TcpListener(IPAddress.IPv6Loopback, port);
                        v6.Start();
                        Listeners.Add(v6);
                    }
                    catch
                    {
                        // IPv6 optional if disabled on host
                    }

                    foreach (TcpListener l in Listeners)
                    {
                        TcpListener captured = l;
                        var acceptThread = new Thread(() => AcceptLoop(captured))
                        {
                            IsBackground = true,
                            Name = "VocabScanHttpAccept"
                        };
                        acceptThread.Start();
                    }

                    return port;
                }
                catch
                {
                    try { if (v4 != null) v4.Stop(); } catch { }
                    try { if (v6 != null) v6.Stop(); } catch { }
                    Listeners.Clear();
                }
            }
            return -1;
        }

        private static void StopServer()
        {
            _running = false;
            foreach (TcpListener l in Listeners)
            {
                try { l.Stop(); } catch { }
            }
            Listeners.Clear();
        }

        private static void AcceptLoop(TcpListener listener)
        {
            while (_running)
            {
                try
                {
                    TcpClient client = listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(HandleClient, client);
                }
                catch
                {
                    if (!_running) break;
                }
            }
        }

        private static void TouchActivity(bool clearBye)
        {
            _clientEverConnected = true;
            Interlocked.Exchange(ref _lastActivityUtcTicks, DateTime.UtcNow.Ticks);
            if (clearBye)
            {
                Interlocked.Exchange(ref _byeReceivedUtcTicks, 0);
            }
        }

        private static void HandleClient(object state)
        {
            using (var client = (TcpClient)state)
            {
                try
                {
                    client.ReceiveTimeout = 5000;
                    client.SendTimeout = 5000;
                    using (NetworkStream ns = client.GetStream())
                    using (var reader = new StreamReader(ns, Encoding.ASCII, false, 1024, true))
                    {
                        string requestLine = reader.ReadLine();
                        if (string.IsNullOrEmpty(requestLine)) return;

                        string line;
                        while (!string.IsNullOrEmpty(line = reader.ReadLine())) { }

                        string[] parts = requestLine.Split(' ');
                        if (parts.Length < 2) return;

                        string rawTarget = parts[1];
                        int qIdx = rawTarget.IndexOf('?');
                        string path = qIdx >= 0 ? rawTarget.Substring(0, qIdx) : rawTarget;
                        path = Uri.UnescapeDataString(path);

                        if (path == "/__vocabscan_ping")
                        {
                            WriteResponse(ns, "200 OK", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("VOCABSCAN_OK"));
                            return;
                        }

                        if (path == "/__vocabscan_heartbeat")
                        {
                            TouchActivity(true);
                            WriteResponse(ns, "200 OK", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("OK"));
                            return;
                        }

                        if (path == "/__vocabscan_bye")
                        {
                            Interlocked.Exchange(ref _byeReceivedUtcTicks, DateTime.UtcNow.Ticks);
                            WriteResponse(ns, "200 OK", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("BYE"));
                            return;
                        }

                        TouchActivity(true);

                        if (path == "/" || string.IsNullOrEmpty(path))
                        {
                            path = "/index.html";
                        }

                        byte[] body;
                        if (!Assets.TryGetValue(path, out body))
                        {
                            WriteResponse(ns, "404 Not Found", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("Not Found"));
                            return;
                        }

                        WriteResponse(ns, "200 OK", GetContentType(path), body);
                    }
                }
                catch
                {
                    // Ignore client disconnect
                }
            }
        }

        private static void WriteResponse(NetworkStream ns, string status, string contentType, byte[] body)
        {
            string header =
                "HTTP/1.1 " + status + "\r\n" +
                "Content-Type: " + contentType + "\r\n" +
                "Content-Length: " + body.Length + "\r\n" +
                "Cache-Control: no-cache\r\n" +
                "Connection: close\r\n\r\n";

            byte[] headerBytes = Encoding.ASCII.GetBytes(header);
            ns.Write(headerBytes, 0, headerBytes.Length);
            ns.Write(body, 0, body.Length);
            ns.Flush();
        }

        private static string GetContentType(string path)
        {
            string ext = Path.GetExtension(path).ToLowerInvariant();
            switch (ext)
            {
                case ".html": return "text/html; charset=utf-8";
                case ".js": return "application/javascript; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".svg": return "image/svg+xml";
                case ".webmanifest": return "application/manifest+json; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".png": return "image/png";
                case ".ico": return "image/x-icon";
                default: return "application/octet-stream";
            }
        }

        private static string FindChromiumAppBrowser()
        {
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            string[] candidates = new[]
            {
                Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(local, @"Google\Chrome\Application\chrome.exe"),
            };

            foreach (string c in candidates)
            {
                if (!string.IsNullOrEmpty(c) && File.Exists(c)) return c;
            }
            return null;
        }

        private static void LaunchAppWindow(string url)
        {
            string browserPath = FindChromiumAppBrowser();
            if (!string.IsNullOrEmpty(browserPath))
            {
                string profileDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "VocabScan",
                    "AppProfile"
                );
                Directory.CreateDirectory(profileDir);

                var psi = new ProcessStartInfo
                {
                    FileName = browserPath,
                    Arguments =
                        "--app=\"" + url + "\" " +
                        "--user-data-dir=\"" + profileDir + "\" " +
                        "--window-size=1180,820 " +
                        "--no-first-run " +
                        "--no-default-browser-check",
                    UseShellExecute = false
                };

                try
                {
                    Process.Start(psi);
                    return;
                }
                catch
                {
                    // Fall through to default browser
                }
            }

            try
            {
                Process.Start(new ProcessStartInfo { FileName = url, UseShellExecute = true });
            }
            catch { }
        }
    }
}
