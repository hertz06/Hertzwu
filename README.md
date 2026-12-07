# 每日待办 2.1

沿用当前 GitHub Pages 路径、manifest 和本机数据键。先配置后台，再合并部署。首次登录可复制本机记录，原列表保留。离线队列按账户保存，恢复网络后重试。并发修改保留云端版本和本地冲突副本，并发删除遇到新版时保留新版。清除浏览器存储前请导出 JSON。

## Supabase 配置

1. 在 SQL Editor 一次执行 supabase/setup.sql。新增 planner_records 保存带版本和删除标记的记录，现有 tasks 表保持原样。已有 tasks 云数据需按实际列定义另行映射导入。
2. Authentication 的 Redirect URLs 包含当前 Pages 完整地址含路径，测试确认邮件与密码恢复链接均返回该页面。
3. 在可信电脑运行 npx web-push generate-vapid-keys。进入 Edge Functions → Secrets 分别保存 VAPID_PUBLIC_KEY、VAPID_PRIVATE_KEY、VAPID_SUBJECT（mailto: 维护者邮箱）及 CRON_SECRET（openssl rand -hex 32 生成）。私钥长期保持稳定。
4. 在仓库根目录执行 supabase functions deploy reminders --project-ref mhpyrkvsfkshskqrpsrd --no-verify-jwt。函数公开读取 VAPID 公钥，发送入口单独验证 CRON_SECRET。service-role 通过函数运行环境读取。
5. Supabase Vault 保存同一个 CRON_SECRET，名称 planner_cron_secret。启用 pg_cron 与 pg_net，再在 SQL Editor 执行以下 SQL。任务每分钟调用一次。

```sql
select cron.schedule('planner-reminders','* * * * *',$job$
 select net.http_post(url:='https://mhpyrkvsfkshskqrpsrd.supabase.co/functions/v1/reminders',
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||
 (select decrypted_secret from vault.decrypted_secrets where name='planner_cron_secret')),
 body:='{"action":"dispatch"}'::jsonb);
$job$);
```

iOS / iPadOS 16.4 起，从 Safari 添加到主屏幕，再从图标启动、登录并在设置中手动启用通知。有日期和时间的未完成任务按订阅时设备时区提醒。早晚时间可分别留空。通知显示通用文案。服务器按设备与事件先登记再发送，以避免重复。调度停机或推送失败可能漏发。系统专注模式、网络及通知权限会影响送达。更新后关闭所有旧窗口并重新打开，使新离线版本生效。
