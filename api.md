Palwold REST API Palwold REST 接口

This is a simple REST API for Palworld.
这是一个适用于《幻兽帕鲁》的简易 REST API。

Need to configuration RESTAPIEnabled=True to use this api.
需要配置 RESTAPIEnabled=True 才能使用此 API。

This api is now experimental. 此 API 目前为实验版本。

About access to the API 关于API的访问权限
These APIs are not designed to be exposed directly to the Internet. Publishing directly to the Internet may result in unauthorized manipulation of the server, which may interfere with play.
这些API并非设计为直接暴露在互联网上。直接发布到互联网可能导致服务器被未经授权地操控，进而可能干扰游戏运行。

It is recommended that they be used within the LAN.
建议在局域网内使用它们。

Authentication 身份验证

HTTP: Basic Auth HTTP：基本认证
Security Scheme Type: 安全方案类型：

http 超文本传输协议

HTTP Authorization Scheme: HTTP 授权方案：

basic 基础


Version: 0.5.0
Get the server info.

GET
http://localhost:8212/v1/api/info
To get the server information.

Request​
Responses​
200
400
401
The server information.

APPLICATION/JSON
Schema
Example (from schema)
SCHEMA

version
string
The server version.

servername
string
The server name.

description
string
The server description.

worldguid
string
The world GUID.

Get player list. 获取玩家列表。

GET 获取
http://localhost:8212/v1/api/players
To get the player list. 获取玩家列表。

Request​ 请求​
Responses​ 响应​
200
400
401
The player list. 玩家列表

APPLICATION/JSON
Schema 模式
Example (from schema) 来自模式的示例
SCHEMA 模式

players 玩家

object[] 对象数组

Array [

name
string
The player name.

accountName
string
User's platform account name.

playerId
string
The player ID.

userId
string
The user ID.

ip
string
The player IP address.

ping
number
The player ping.

location_x
number
The player location X.

location_y
number
The player location Y.

level
integer
Current player game level.

building_count
integer
The number of buildings owned by the player.

]

Get the server settings. 获取服务器设置。

GET 获取
http://localhost:8212/v1/api/settings
To get the server settings. 获取服务器设置。

Request​ 请求​
Responses​ 响应​
200
400
401
The server settings. 服务器设置

APPLICATION/JSON
Schema 模式
Example (from schema) 来自模式的示例
SCHEMA 模式

Difficulty 难度
string 字符串
DayTimeSpeedRate 白天速度倍率
number 数字
NightTimeSpeedRate 夜间时间速度倍率
number 数字
ExpRate 经验倍率
number 数字
PalCaptureRate Pal捕获率
number 数字
PalSpawnNumRate 帕鲁生成数量倍率
number 数字
PalDamageRateAttack
number 数字
PalDamageRateDefense Pal防御伤害倍率
number 数值
PlayerDamageRateAttack
number 数字
PlayerDamageRateDefense 玩家攻击伤害倍率
number 数字
PlayerStomachDecreaceRate 玩家饱腹度下降速率
number 数值
PlayerStaminaDecreaceRate 玩家耐力降低率
number 数字
PlayerAutoHPRegeneRate
number 数字
PlayerAutoHpRegeneRateInSleep
number 数字
PalStomachDecreaceRate 帕鲁饱食度下降速率
number 数字
PalStaminaDecreaceRate 帕鲁体力消耗速率
number 数字
PalAutoHPRegeneRate PalAutoHP再生
number 数字
PalAutoHpRegeneRateInSleep
number 数字
BuildObjectDamageRate 建造物伤害倍率
number 数字
BuildObjectDeteriorationDamageRate 建筑损坏率
number 数字
CollectionDropRate 收集掉落率
number 数字
CollectionObjectHpRate 收集物生命值倍率
number 数字
CollectionObjectRespawnSpeedRate 收集物重生速度倍率
number 数字
EnemyDropItemRate 敌人掉落物品率
number 数字
DeathPenalty 死亡惩罚
string 字符串
bEnablePlayerToPlayerDamage 启用玩家对玩家伤害
boolean 布尔值
bEnableFriendlyFire 启用友军火力
boolean 布尔值
bEnableInvaderEnemy 启用入侵敌人
boolean 布尔值
bActiveUNKO
boolean 布尔值
bEnableAimAssistPad bEnableAimAssis Pad
boolean 布尔值
bEnableAimAssistKeyboard
boolean 布尔型
DropItemMaxNum 掉落物品最大数量
number 数字
DropItemMaxNum_UNKO 掉落物品最大数量_未知
number 数字
BaseCampMaxNum 基地最大数量
number 数字
BaseCampWorkerMaxNum 基地工人最大数量
number 数字
DropItemAliveMaxHours
number 数字
bAutoResetGuildNoOnlinePlayers
boolean 布尔值
AutoResetGuildTimeNoOnlinePlayers 自动重置公会离线玩家时间
number 数字
GuildPlayerMaxNum 公会玩家最大数量
number 数字
PalEggDefaultHatchingTime 帕尔蛋默认孵化时间
number 数字
WorkSpeedRate 工作速度系数
number 数字
bIsMultiplay
boolean 布尔值
bIsPvP PvP
boolean 布尔值
bCanPickupOtherGuildDeathPenaltyDrop 可拾取其他公会死亡惩罚掉落物
boolean 布尔值
bEnableNonLoginPenalty 启用未登录惩罚
boolean 布尔型
bEnableFastTravel 启用快速旅行
boolean 布尔值
bIsStartLocationSelectByMap 是否通过地图选择起始位置
boolean 布尔值
bExistPlayerAfterLogout 登出后保留玩家
boolean 布尔值
bEnableDefenseOtherGuildPlayer 是否允许防御其他公会玩家
boolean 布尔值
CoopPlayerMaxNum 合作玩家最大数量
number 数字
ServerPlayerMaxNum 服务器玩家最大数量
number 数字
ServerName 服务器名称
string 字符串
ServerDescription 服务器描述
string 字符串
PublicPort 公共港口
number 数字
PublicIP 公共知识产权
string 字符串
RCONEnabled RCON 已启用
boolean 布尔值
RCONPort RCON端口
number 数字
Region 地区
string 字符串
bUseAuth
boolean 布尔值
BanListURL 封禁列表URL
string 字符串
RESTAPIEnabled RESTAPI 已启用
boolean 布尔值
RESTAPIPort RESTAPI端口
number 数字
bShowPlayerList 是否显示玩家列表
boolean 布尔值
AllowConnectPlatform 允许连接平台
string 字符串
bIsUseBackupSaveData 是否使用备份存档数据
boolean 布尔值
LogFormatType 日志格式类型
string 字符串


Get the server metrics.

GET
http://localhost:8212/v1/api/metrics
To get the server metrics.

Request​
Responses​
200
400
401
The server metrics.

APPLICATION/JSON
Schema
Example (from schema)
SCHEMA

serverfps
integer
The server FPS.

currentplayernum
integer
The number of current players.

serverframetime
number
Server frame time (ms)

maxplayernum
integer
The maximum number of players.

uptime
integer
The server uptime of seconds.

days
integer
The server days of in-game.

Announce message.

POST
http://localhost:8212/v1/api/announce
To announce the message.

Request​
APPLICATION/JSON
BODY

REQUIRED

Must use with request body.

message
string
REQUIRED
The message to announce.

Kick player.

POST
http://localhost:8212/v1/api/kick
To kick the player.

Request
application/json
Body

required

Must use with request body.

userid
string
required
The player ID to kick.

message
string
The message to display to the kicked player.

Responses
200
400
401
The player was kicked.

Ban player.

POST
http://localhost:8212/v1/api/ban
To ban the player.

Request​
APPLICATION/JSON
BODY

REQUIRED

Must use with request body.

userid
string
REQUIRED
The player ID to ban.

message
string
The message to display to the banned player.

Responses​
200
400
401
The player was banned.

Unban player.

POST
http://localhost:8212/v1/api/unban
To unban the player.

Request
application/json
Body

required

Must use with request body.

userid
string
required
The player ID to unban.

Responses
200
400
401
The player was unbanned.

Save the world

POST
http://localhost:8212/v1/api/save
To save the world.

Request​
Responses​
200
400
401
Successfully saved the world.

Shutdown the server.

POST
http://localhost:8212/v1/api/shutdown
To shutdown the server.

Request​
APPLICATION/JSON
BODY

REQUIRED

Must use with request body.

waittime
integer
REQUIRED
The time to wait before shutting down the server.

message
string
The message to display before shutting down the server.

Responses​
200
400
401
The server will shutdown.

Force stop the server.

POST
http://localhost:8212/v1/api/stop
To force stop the server.

Request
Responses
200
400
401
The server force stopped.