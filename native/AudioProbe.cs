using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorComObject { }

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
    [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
    [PreserveSig] int Activate(ref Guid id, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object interfacePointer);
    [PreserveSig] int OpenPropertyStore(int stgmAccess, out IntPtr properties);
    [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    [PreserveSig] int GetState(out int state);
}

[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 {
    [PreserveSig] int GetAudioSessionControl(IntPtr AudioSessionGuid, int StreamFlags, out IntPtr SessionControl);
    [PreserveSig] int GetSimpleAudioVolume(IntPtr AudioSessionGuid, int StreamFlags, out IntPtr AudioVolume);
    [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator SessionEnum);
}

[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator {
    [PreserveSig] int GetCount(out int SessionCount);
    [PreserveSig] int GetSession(int SessionIndex, out IAudioSessionControl Session);
}

[Guid("F4B1A599-7266-4319-A8CA-E70ACB11E8CD"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl {
    [PreserveSig] int GetState(out int pRetVal);
    [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
    [PreserveSig] int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string Value, [MarshalAs(UnmanagedType.LPStruct)] Guid EventContext);
    [PreserveSig] int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
    [PreserveSig] int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string Value, [MarshalAs(UnmanagedType.LPStruct)] Guid EventContext);
    [PreserveSig] int GetGroupingParam(out Guid pRetVal);
    [PreserveSig] int SetGroupingParam([MarshalAs(UnmanagedType.LPStruct)] Guid Override, [MarshalAs(UnmanagedType.LPStruct)] Guid EventContext);
    [PreserveSig] int RegisterAudioSessionNotification(IntPtr NewNotifications);
    [PreserveSig] int UnregisterAudioSessionNotification(IntPtr NewNotifications);
}

[Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 : IAudioSessionControl {
    [PreserveSig] new int GetState(out int pRetVal);
    [PreserveSig] new int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
    [PreserveSig] new int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string Value, [MarshalAs(UnmanagedType.LPStruct)] Guid EventContext);
    [PreserveSig] new int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
    [PreserveSig] new int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string Value, [MarshalAs(UnmanagedType.LPStruct)] Guid EventContext);
    [PreserveSig] new int GetGroupingParam(out Guid pRetVal);
    [PreserveSig] new int SetGroupingParam([MarshalAs(UnmanagedType.LPStruct)] Guid Override, [MarshalAs(UnmanagedType.LPStruct)] Guid EventContext);
    [PreserveSig] new int RegisterAudioSessionNotification(IntPtr NewNotifications);
    [PreserveSig] new int UnregisterAudioSessionNotification(IntPtr NewNotifications);

    [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
    [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
    [PreserveSig] int GetProcessId(out int pRetVal);
    [PreserveSig] int IsSystemSoundsSession();
    [PreserveSig] int SetDuckingPreference(bool optOut);
}

[Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioMeterInformation {
    [PreserveSig] int GetPeakValue(out float peak);
    [PreserveSig] int GetMeteringChannelCount(out int channelCount);
    [PreserveSig] int GetChannelsPeakValues(int channelCount, [Out, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 0)] float[] peakValues);
    [PreserveSig] int QueryHardwareSupport(out int pdwHardwareSupportMask);
}

public static class AudioMonitor {
    static IAudioMeterInformation? Meter;
    static IAudioSessionManager2? SessionManager;
    static float CurrentPeak;
    static float SmoothedPeak;
    static float MaxRecentPeak;
    static bool IsBeat;
    static bool IsPlaying;
    static int ActiveSessions;
    static int ConsecutiveActiveFrames;
    static int ConsecutiveSilentFrames;
    static long LastBeatTime;
    static readonly float[] Recent = new float[16];
    static int RecentIdx;
    static readonly int MyPid = Process.GetCurrentProcess().Id;

    public static void Start() {
        var t = new Thread(Loop) { IsBackground = true };
        t.SetApartmentState(ApartmentState.MTA);
        t.Start();
    }

    static void ResetDevice() {
        Meter = null;
        SessionManager = null;
    }

    static void Loop() {
        while (true) {
            try {
                if (Meter == null || SessionManager == null) {
                    var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorComObject();
                    if (enumerator.GetDefaultAudioEndpoint(0, 1, out var dev) == 0 && dev != null) {
                        var meterIid = new Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064");
                        if (dev.Activate(ref meterIid, 1, IntPtr.Zero, out var meterObj) == 0 && meterObj is IAudioMeterInformation m) {
                            Meter = m;
                        }
                        var sessionMgrIid = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
                        if (dev.Activate(ref sessionMgrIid, 1, IntPtr.Zero, out var mgrObj) == 0 && mgrObj is IAudioSessionManager2 sm) {
                            SessionManager = sm;
                        }
                    }
                }

                if (Meter != null) {
                    if (Meter.GetPeakValue(out float p) == 0) {
                        CurrentPeak = p;
                        SmoothedPeak = SmoothedPeak * 0.75f + p * 0.25f;
                        Recent[RecentIdx] = p;
                        RecentIdx = (RecentIdx + 1) % Recent.Length;

                        float avg = 0f;
                        float max = 0f;
                        for (int i = 0; i < Recent.Length; i++) {
                            avg += Recent[i];
                            if (Recent[i] > max) max = Recent[i];
                        }
                        avg /= Recent.Length;
                        MaxRecentPeak = max;

                        // Check active external media sessions
                        int activeSessions = 0;
                        if (SessionManager != null) {
                            if (SessionManager.GetSessionEnumerator(out var sessionEnum) == 0 && sessionEnum != null) {
                                sessionEnum.GetCount(out int sCount);
                                for (int i = 0; i < sCount; i++) {
                                    if (sessionEnum.GetSession(i, out var sess) == 0 && sess != null) {
                                        sess.GetState(out int state);
                                        if (state == 1) { // AudioSessionStateActive
                                            int pid = 0;
                                            if (sess is IAudioSessionControl2 s2) {
                                                s2.GetProcessId(out pid);
                                            }
                                            if (pid != MyPid) {
                                                activeSessions++;
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        ActiveSessions = activeSessions;

                        // Strict music playback condition:
                        // 1. Audible peak (>= 0.05)
                        // 2. Either active media session or sustained audio signal (>= 0.08)
                        bool hasRealAudio = (p >= 0.008f && activeSessions > 0) || (p >= 0.012f);

                        if (hasRealAudio) {
                            ConsecutiveActiveFrames++;
                            ConsecutiveSilentFrames = 0;
                            // Require at least 4 consecutive frames (~100ms) to filter out single-click transients
                            if (ConsecutiveActiveFrames >= 4) {
                                IsPlaying = true;
                            }
                        } else {
                            ConsecutiveSilentFrames++;
                            ConsecutiveActiveFrames = Math.Max(0, ConsecutiveActiveFrames - 1);
                            // Require ~25 frames of silence (~625ms) before declaring playback stopped
                            if (ConsecutiveSilentFrames >= 25) {
                                IsPlaying = false;
                            }
                        }

                        // Beat detection only when actively playing music
                        long now = Environment.TickCount64;
                        if (IsPlaying && p > avg * 1.35f + 0.08f && now - LastBeatTime > 220) {
                            IsBeat = true;
                            LastBeatTime = now;
                        } else {
                            IsBeat = false;
                        }
                    } else {
                        ResetDevice();
                    }
                }
            } catch {
                ResetDevice();
            }
            Thread.Sleep(25);
        }
    }

    public static object GetMetrics() {
        return new {
            peak = Math.Round(CurrentPeak, 3),
            smoothed = Math.Round(SmoothedPeak, 3),
            max = Math.Round(MaxRecentPeak, 3),
            playing = IsPlaying,
            sessions = ActiveSessions,
            beat = IsBeat
            ,available=Meter!=null
        };
    }
}
