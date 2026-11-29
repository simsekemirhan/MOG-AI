param(
  [Parameter(Mandatory = $true)]
  [ValidateRange(0, 100)]
  [int]$Level
)

# Fixed, non-interpolated Windows Core Audio helper.
# The renderer can only submit a bounded integer; no command text reaches this script.
$source = @"
using System;
using System.Runtime.InteropServices;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorComObject { }

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator
{
    int f0();
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice
{
    int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
}

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume
{
    int f1();
    int f2();
    int f3();
    int f4();
    int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
    int GetMasterVolumeLevelScalar(out float pfLevel);
}

public static class MogAudio
{
    public static void SetVolume(float level)
    {
        var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
        IMMDevice device;
        Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(0, 1, out device));
        Guid iid = typeof(IAudioEndpointVolume).GUID;
        object raw;
        Marshal.ThrowExceptionForHR(device.Activate(ref iid, 7, IntPtr.Zero, out raw));
        var endpoint = (IAudioEndpointVolume)raw;
        Guid context = Guid.Empty;
        Marshal.ThrowExceptionForHR(endpoint.SetMasterVolumeLevelScalar(level, ref context));
    }
}
"@

Add-Type -TypeDefinition $source -Language CSharp | Out-Null
[MogAudio]::SetVolume([float]($Level / 100.0))
Write-Output "OK"
