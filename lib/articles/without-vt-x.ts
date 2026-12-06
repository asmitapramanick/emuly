import type { Article } from "./article";

export const NO_VTX: Article = {
  path: "/android-emulator-without-vt-x",
  title: "Run an Android emulator without VT-x or virtualization",
  description: "Why the Android emulator needs VT-x or AMD-V, how to check and turn it on, and what to use when your computer cannot: a real phone or a free cloud emulator.",
  answer: "The modern Android emulator needs hardware virtualization: Intel VT-x or AMD-V on x86 computers. Without it, the emulator does not start, or it is far too slow to use. First check if your CPU has it and turn it on in the BIOS. If you cannot, use a real phone or a cloud emulator such as [Emuly](/), where the virtualization runs on a remote machine.",
  published: "2026-11-29",
  updated: "2026-11-29",
  readMin: 5,
  keywords: ["Android emulator without VT-x", "Android emulator without virtualization", "VT-x not available Android emulator", "AMD-V Android emulator", "HAXM alternative", "Android emulator no hardware acceleration"],
  sections: [
    { id: "why", title: "Why the emulator needs VT-x", blocks: [
      { p: "The emulator runs Android in a virtual machine. With VT-x or AMD-V, the CPU runs Android code almost directly, so the phone feels fast. Without it, every instruction must be translated in software. Google's x86_64 system images depend on this acceleration, and recent emulator versions refuse to start without it." },
      { p: "Older guides suggest ARM system images as a workaround. Recent emulator versions no longer run ARM images on x86 computers, so this workaround is gone." },
    ] },
    { id: "check", title: "Check if your computer has it", blocks: [
      { list: [
        ["Windows", "Open **Task Manager**, then **Performance**, then **CPU**. Look for **Virtualization: Enabled**."],
        ["Linux", "Run `egrep -c '(vmx|svm)' /proc/cpuinfo`. A number above 0 means the CPU supports it. Then check that `/dev/kvm` exists."],
        ["macOS", "Apple silicon Macs and recent Intel Macs support it. The emulator uses the macOS Hypervisor framework."],
      ] },
    ] },
    { id: "enable", title: "Turn it on", blocks: [
      { p: "Most computers have virtualization, but it is turned off by default. To turn it on:" },
      { steps: [
        "Restart the computer and open the BIOS or UEFI setup. The key is often F2, F10, F12 or Delete.",
        "Find **Intel Virtualization Technology**, **VT-x**, **SVM Mode** or **AMD-V**, often under **Advanced** or **CPU configuration**.",
        "Set it to **Enabled**, save and restart.",
        "On Windows, also turn on **Windows Hypervisor Platform** in **Turn Windows features on or off**. The emulator uses it to share virtualization with WSL 2 and Hyper-V.",
      ] },
    ] },
    { id: "cannot", title: "When you cannot turn it on", blocks: [
      { p: "Some computers cannot run an accelerated emulator at all:" },
      { list: [
        ["Old or low-end CPU", "Some older or budget processors do not have VT-x."],
        ["Locked work laptop", "Your IT team controls the BIOS and the Windows features."],
        ["Virtual machine or cloud desktop", "The host must allow nested virtualization, and many do not."],
        ["Chromebook", "Most Chromebooks cannot run the Android emulator."],
      ] },
      { p: "For these cases, run the emulator somewhere else." },
    ] },
    { id: "options", title: "Options without VT-x", blocks: [
      { table: { head: ["Option", "Needs VT-x on your computer", "Cost", "Notes"], us: "Cloud emulator (Emuly)", rows: [
        ["Cloud emulator (Emuly)", "No", "Free", "Android 16 with KVM on a remote machine. About 30 h a month on GitHub Free."],
        ["Real phone over USB", "No", "Free", "The fastest choice if you have an Android phone."],
        ["Paid cloud device farm", "No", "Paid", "Real phones from many brands. Free trials are short."],
        ["Software emulation", "No", "Free", "Too slow for app testing on modern Android."],
      ] } },
      { p: "Emuly runs the emulator in a GitHub Codespace on your own account. That machine has KVM, the Linux version of hardware virtualization. Your computer only shows the screen in the browser, so it needs no virtualization." },
      { facts: true },
    ] },
  ],
  related: [
    { href: "/android-emulator-for-low-ram-laptop", title: "Android emulator for a low-RAM laptop (4 GB or 8 GB)" },
    { href: "/android-emulator-in-github-codespaces", title: "Run Android Studio's emulator in GitHub Codespaces" },
    { href: "/compare", title: "Free Android emulators online, compared" },
  ],
};
