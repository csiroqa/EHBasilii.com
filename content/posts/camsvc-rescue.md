---
title: "删除有主数据库后竟然？——Capability Access Manager Service 翻车抢救"
date: 2026-07-22T00:20:00+08:00
draft: false
slug: camsvc-rescue
author:
  name: "Eleutherus Hēsychius Basiliī"
  link: "https://www.ehbasilii.com/"
description: "Windows 11 25H2 的 CapabilityAccessManager.db-wal 占用数十 GB。记录误删数据库后的故障、恢复经过，以及如何只读检查文件大小和服务状态。"
keywords:
  - Windows
  - camsvc
  - Capability Access Manager
  - SQLite
  - WAL
  - 翻車
  - 修復
comment: true
weight: 0
tags:
  - Windows
  - SQLite
  - camsvc
  - 翻车记录
categories:
  - 技術
hiddenFromHomePage: false
hiddenFromSearch: false
hiddenFromRelated: false
hiddenFromFeed: false
summary: "删库之后，Wi-Fi 连不上，相机也打不开了。折腾四个多小时，重启后总算恢复。七天后再看，1 MiB 的主库旁边又躺着一个 2.11 GiB 的日志。"
---

> 原稿使用 DeepSeek-V3.2 整理语言
>
> **修订说明**　撤回旧稿中单删 WAL 和重置目录权限的建议。照做可能丢失数据或改变系统权限。下文只保留查询命令。

## 腾出了四十多 GB，然后呢？

我的电脑跑的是 Windows 11 25H2。那阵子磁盘眼看就满了，一路查到 `C:\ProgramData\Microsoft\Windows\CapabilityAccessManager`。两个数据库的 WAL 日志加起来四十多 GB，光一个就占了三十多 GB。

我把它们当成了缓存。Windows 不让我删，我就取得所有权，给管理员组加了完全控制权限，把目录里的文件删了个精光。

然后，报应来得很快。

| 时间 | 当时的记录 |
| --- | --- |
| 2026 年 7 月 14 日以前 | 改权限，删掉两个库及其配套文件 |
| 7 月 14 日 21:18 | Wi-Fi 连不上，相机打不开，定位没反应，设置的隐私页也会闪退 |
| 21:19–23:52 | 检查系统文件、修复映像、重置应用，症状还在 |
| 23:52–次日 01:40 | 想起删库这回事，找 ChatGPT 和 Gemini 一起排查，又动了权限、服务配置和组件注册 |
| 7 月 15 日重启后 | 上述功能恢复正常 |

我很想给这四个多小时排个功劳簿。麻烦在于，改完一堆东西我才重启。要是当时什么都不动，先重启一次，结果会怎样？这次没试，事后也就答不上来了。

## 七天后再看

7 月 22 日写稿时，我又列了一次目录。摘三行，大小按字节计。

| 文件 | 最后写入时间 | 字节 |
| --- | --- | ---: |
| `CapabilityAccessManager.db` | 07/15 01:35 | 1,048,576 |
| `CapabilityAccessManager.db-wal` | 07/22 22:13 | 2,264,413,832 |
| `CapabilityConsentStorage.db-wal` | 07/20 02:56 | 156,592 |

主库只有 1 MiB，旁边的日志却有约 2.11 GiB。机器已经能用了，磁盘占用这件事还值得追。单凭这张快照，算不出它每天长多少，更看不出里面有多少数据还没写回主库。

## 为什么不能把 WAL 当缓存清

SQLite [默认使用 DELETE 回滚日志模式](https://www.sqlite.org/pragma.html#pragma_journal_mode)。启用 [WAL 模式](https://www.sqlite.org/wal.html) 后，事务可以先提交到 WAL，稍后再由检查点操作把相应页面写回主库。于是一个看起来很完整的 `.db`，单拎出来，可能少了已经提交的修改。把它改名备份，再删掉旁边的 WAL，也有同样的问题。

有读事务一直占着旧快照，检查点就可能无法完成。反过来，检查点完成后，SQLite 也可能留着文件循环使用。文件大，不能据此诊断检查点卡死。我当时没留下检查点记录，也没把改权限和删文件分开测试。至于 Wi-Fi 究竟在哪一步受了影响，凭这份时间线还画不出服务依赖图。

## 再遇到，我会先查什么

先记下系统版本和剩余空间，在不同时间各查一次文件大小，顺手记下几个服务当时的状态。下面两条查询可以分开跑。若目录拒绝访问，就跳过文件查询，别为看一眼大小再去接管目录。

```powershell
$folder = Join-Path $env:ProgramData 'Microsoft\Windows\CapabilityAccessManager'
Get-ChildItem -LiteralPath $folder -File -Force -ErrorAction Stop |
    Select-Object Name, Length, LastWriteTime
Get-Service -Name camsvc, lfsvc, WlanSvc |
    Select-Object Name, Status, StartType
```

服务状态只是一个瞬间的记录。看到某项停着，先实际打开相机、试连 Wi-Fi、查看定位和设置页，记下报错和时间，再对照事件查看器。

微软在 [2026 年 6 月 23 日的 KB5095093 预览更新说明](https://support.microsoft.com/help/5095093) 中提到改善了 `CapabilityAccessManager.db-wal` 的磁盘空间使用。说明没有给出大小上限，也没说它能恢复被删的库。现在排查时，我会通过 Windows 更新检查适用于本机的累积更新，在更新历史里核对系统版本。单搜一个旧 KB 号，搜不到也不能断定缺了修复。

如果已经误删，先停手，保留剩余文件和日志，备份重要资料。若功能仍异常，带着版本、时间线和错误记录找系统管理员或微软支持评估恢复方案。那晚我试过的那些命令，最不值得复刻的恰恰是「全跑一遍」。
