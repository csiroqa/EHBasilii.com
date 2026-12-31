---
title: "Deleted That ‘Orphaned’ Database and Everything Broke — A camsvc Rescue Story"
date: 2026-07-22T00:21:30+08:00
draft: false
slug: camsvc-rescue
author:
  name: "Eleutherus Hēsychius Basiliī"
  link: "https://www.ehbasilii.com/"
description: "A Windows 11 25H2 case study on a growing CapabilityAccessManager.db-wal file, the risks of deleting it and read-only checks for disk usage and service status."
keywords:
  - Windows
  - camsvc
  - SQLite
  - WAL
  - Capability Access Manager
  - crash
  - recovery
comment: true
weight: 0
tags:
  - Windows
  - SQLite
  - camsvc
  - postmortem
categories:
  - Tech
hiddenFromHomePage: false
hiddenFromSearch: false
hiddenFromRelated: false
hiddenFromFeed: false
summary: "I spent four hours trying to get Wi-Fi, the camera and location working again. By the time I rebooted, I’d changed too much to tell which fix had worked. A week later, the 1 MiB database had a 2.11 GiB log beside it."
---

> DeepSeek-V3.2 helped polish the original translation.
>
> **Correction** — I withdraw my earlier advice to delete the WAL separately or reset directory permissions. Those steps risk data loss or changes to system permissions. The commands below only read information.

## I got my 40 GB back

My Windows 11 25H2 machine was running out of space. I traced over 40 GB to two WAL files in `C:\ProgramData\Microsoft\Windows\CapabilityAccessManager`. One alone took up more than 30 GB.

I figured they were caches. Windows refused to let me delete them, so I took ownership, granted the Administrators group full control and emptied the directory.

| When (2026) | What I observed or tried |
| --- | --- |
| Before July 14 | Changed permissions and deleted both databases and their companion files |
| July 14, 21:18 | Wi-Fi would not connect, the camera would not open, location failed and the privacy page in Settings crashed |
| 21:19–23:52 | Checked system files, serviced the Windows image and reset apps. Symptoms persisted |
| 23:52–01:40 the next day | Remembered the deletion. With help from ChatGPT and Gemini, I changed permissions, service settings and component registration |
| July 15, after a reboot | All four functions worked again |

I would love to know which of those four hours of work paid off. By the time I rebooted I had changed too many things. Would a reboot alone have worked? I never tried it.

## A week later

On July 22, while writing this up, I listed the directory again. Here are three entries.

| File | Last write | Bytes |
| --- | --- | ---: |
| `CapabilityAccessManager.db` | July 15 01:35 | 1,048,576 |
| `CapabilityAccessManager.db-wal` | July 22 22:13 | 2,264,413,832 |
| `CapabilityConsentStorage.db-wal` | July 20 02:56 | 156,592 |

A 1 MiB database had a roughly 2.11 GiB log beside it. The machine worked again, but disk usage still deserved attention. One snapshot tells me neither the growth rate nor how much data was waiting to be written back.

## Why I leave the WAL alone

SQLite [defaults to DELETE rollback journaling](https://www.sqlite.org/pragma.html#pragma_journal_mode). In [WAL mode](https://www.sqlite.org/wal.html), a transaction can commit to the log before a checkpoint copies pages back to the database. Copying just the main file can miss committed changes. Renaming it as a backup and deleting the WAL carries the same risk.

A long-running reader can prevent a checkpoint from finishing. SQLite can also reuse a large WAL after a successful checkpoint. Size alone cannot distinguish the two. I had no checkpoint trace, and I never isolated the permissions change from the deletion. The timeline cannot establish how Wi-Fi was affected either.

## What I would check first

Record the OS build and free space. Compare file sizes at different times and note service status. The queries below run independently. If access is denied, skip the file listing instead of taking ownership.

```powershell
$folder = Join-Path $env:ProgramData 'Microsoft\Windows\CapabilityAccessManager'
Get-ChildItem -LiteralPath $folder -File -Force -ErrorAction Stop |
    Select-Object Name, Length, LastWriteTime
Get-Service -Name camsvc, lfsvc, WlanSvc |
    Select-Object Name, Status, StartType
```

Service status is a snapshot. Test the camera, Wi-Fi, location and Settings, then match any errors and timestamps against Event Viewer.

Microsoft’s [June 23, 2026 preview release notes for KB5095093](https://support.microsoft.com/help/5095093) mention improved disk usage for `CapabilityAccessManager.db-wal`. They promise neither a size cap nor recovery of deleted databases. Check Windows Update for applicable cumulative updates and compare your build with update history. A search for one old KB number can miss a later cumulative update.

If you already deleted files, preserve what remains, save the logs and back up important data. If symptoms persist, take your build number, timeline and errors to your administrator or Microsoft Support. Running everything I tried that night would make it much harder to tell what helped.
