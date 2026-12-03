# 视频模块（一期）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在创作者端落地「作品 · 视频」模块：独立视频聚合（集 / 版本 / 状态机）+ 复用审核表 + PC 审核工作台视频页签，一期不接真实视频文件。

**Architecture:** 后端新增 `smartscript-content` 的 `sys_work_video*` 三张表、三套 Mapper、一个服务与一个 App 控制器；审核复用 `sys_review_record`，在 `smartscript-review` 定义 `ReviewTargetHandler` 接口，`smartscript-content` 提供 `VideoReviewTargetHandler` 实现回写。前端创作者端新增视频列表 / 新建 / 详情三个页面与路由，PC 端在现有 `ReviewWorkbench.vue` 加第三个目标页签，不新增菜单。

**Tech Stack:** Java 17 / Spring Boot 3 / MyBatis / JUnit 5 + Mockito（后端）；Vue 3 `<script setup>` / Vue Router 4 / Element Plus 2.14.5 / Vite 8 / `node --test`（前端）。

**Spec:** `C:\Users\骆巍\Desktop\剧本项目\视频模块落地设计.md`（241 行，已批准；本计划逐条实现它，冲突以该文档为准）

## Global Constraints

- 接口前缀固定 `/api/v1/content/videos`；控制器沿用 `@PreAuthorize("@contentAuthorAccess.allowed()")`。
- 当前用户只能来自 `IdentityProvider.currentUserId()`；请求体一律不接受 `userId` / `ownerId`。
- 非本人访问视频一律返回 404（服务层抛 `SecurityException`），不返回 403，不泄露标题等字段。
- `portal` 仅是内容模式，任何地方不得用它做授权判断。
- 视频状态机只允许：`draft→reviewing→approved→published→offline`，以及 `reviewing→revision|rejected`、`revision|rejected→reviewing`、`offline→published`。其他跳转返回 400。
- 可提交审核 / 可同步分镜：`draft`、`revision`、`rejected`。可发布：仅 `approved`。可下架：仅 `published`。可删除：非 `reviewing` 且非 `published`。
- 集唯一键 `(video_id, episode_no)`；一期集状态恒为 `structured`；`object_key/file_url/file_size` 一期不写。
- 版本表字段为 `version_id / video_id / version_no / note / manifest_json / created_by / created_at`；创建写 v1（说明「按分镜生成」），同步写新版本（说明「分镜同步」）。
- 资产口径不做改动：人物来自 `sys_work_character`，物品来自创作台账 `sys_work_ledger.items` / `props` 自由文本，一行一条；为空时显示空态，不伪造数据。
- 审核通过 ≠ 自动发布；`published` 只由作者点「发布」产生。
- 后端测试只用 JUnit 5 + Mockito，不启动 Spring 上下文、不连数据库。
- 前端不引入新依赖；沿用现有设计令牌（`--paper` / `--ink` / `--indigo` / `--cinnabar` / `--bamboo` / `--ochre`）与全局 `.workitem` / `.work-cover` / `.stamp` 样式。
- 技术方案文档 `视频模块技术方案.md` 按用户要求保持原样，不改。
- **不自动 git commit。** 每个任务以「测试通过」为完成点；如用户明确要求提交，再单独确认后执行。三个仓库当前都在 `main` 上，本计划不做分支切换。

## Review Focus

1. 越权访问：非本人打开视频详情、修改、删除、提交审核、同步 — 期望 404 + 不泄露字段，绝不能是 400/403 或部分数据。
2. 并发/重复提交审核：同一条视频已在审核中时再次提交 — 期望 400 且只存在一条 `pending` 记录。
3. 章节被删除后「同步分镜」 — 期望对应集被移除，集号重排为 1..N 连续无空洞。
4. 审核列表与详情的目标串台 — 视频记录必须显示视频标题、关联剧本标题、集数，作品记录的列与行为完全不变。
5. 台账 / 人物为空 — 期望显示空态提示，不编造人物出场次数或物品。

---

### Task 1: 数据表与领域对象

**Files:**
- Modify: `smart-script-backend/sql/smartscript_full_init.sql`（在 `sys_work_volume` 建表语句之后、`user_creator_application` 之前插入三张表）
- Create: `smart-script-backend/sql/migrations/b/B_20261202_001__work_video.sql`
- Create: `smart-script-backend/smartscript-content/src/main/java/com/smartscript/platform/content/domain/SysWorkVideo.java`
- Create: `.../content/domain/SysWorkVideoEpisode.java`
- Create: `.../content/domain/SysWorkVideoVersion.java`

**Interfaces:**
- Consumes: 无
- Produces:
  - `SysWorkVideo extends BaseEntity`，属性 `Long videoId, String videoNo, Long workId, Long ownerId, String title, String coverUrl, String summary, String status, Integer durationSeconds, Integer episodeCount, Long totalSize, Long currentVersionId, Long latestReviewId, java.util.Date publishedAt, Integer isDeleted`，全部带 getter/setter。
  - `SysWorkVideoEpisode`，属性 `Long videoEpisodeId, videoId; Integer episodeNo; String title; Long sourceChapterId; Integer storyboardCount; String status; Integer sortNo; Integer durationSeconds; String objectKey, fileUrl; Long fileSize; Date createTime, updateTime`。
  - `SysWorkVideoVersion`，属性 `Long versionId, videoId; Integer versionNo; String note, manifestJson; Long creatorId; Date createdAt`。

- [ ] **Step 1: 在初始化脚本中插入三张表**

在 `sql/smartscript_full_init.sql` 的 `sys_work_volume` 建表语句结束（`COMMENT='作品卷级状态快照（写正文时注入）';`）之后插入：

```sql
CREATE TABLE IF NOT EXISTS `sys_work_video` (
  `video_id` bigint NOT NULL AUTO_INCREMENT COMMENT '视频ID',
  `video_no` varchar(32) COLLATE utf8mb4_general_ci NOT NULL COMMENT '业务编号，如 VD202612020001',
  `work_id` bigint DEFAULT NULL COMMENT '关联剧本ID',
  `owner_id` bigint NOT NULL COMMENT '创作者用户ID',
  `title` varchar(100) COLLATE utf8mb4_general_ci NOT NULL COMMENT '视频名称',
  `cover_url` varchar(500) COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT '封面地址',
  `summary` varchar(1000) COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT '简介',
  `status` varchar(20) COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'draft' COMMENT 'draft/reviewing/approved/revision/rejected/published/offline',
  `duration_seconds` int NOT NULL DEFAULT '0' COMMENT '预计总时长（秒）',
  `episode_count` int NOT NULL DEFAULT '0' COMMENT '集数',
  `total_size` bigint NOT NULL DEFAULT '0' COMMENT '总文件大小（字节）',
  `current_version_id` bigint DEFAULT NULL COMMENT '当前版本ID',
  `latest_review_id` bigint DEFAULT NULL COMMENT '最近一次审核记录ID',
  `published_at` datetime DEFAULT NULL COMMENT '发布时间',
  `create_by` varchar(64) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `create_time` datetime DEFAULT NULL,
  `update_by` varchar(64) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `update_time` datetime DEFAULT NULL,
  `remark` varchar(500) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `is_deleted` tinyint NOT NULL DEFAULT '0',
  PRIMARY KEY (`video_id`) USING BTREE,
  UNIQUE KEY `uk_video_no` (`video_no`) USING BTREE,
  KEY `idx_owner_status` (`owner_id`,`is_deleted`,`status`) USING BTREE,
  KEY `idx_work` (`work_id`) USING BTREE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='创作者成片';

CREATE TABLE IF NOT EXISTS `sys_work_video_episode` (
  `video_episode_id` bigint NOT NULL AUTO_INCREMENT,
  `video_id` bigint NOT NULL,
  `episode_no` int NOT NULL COMMENT '集号，从1开始',
  `title` varchar(100) COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT '分集标题',
  `source_chapter_id` bigint DEFAULT NULL COMMENT '来源剧本章节ID',
  `storyboard_count` int NOT NULL DEFAULT '0' COMMENT '关联分镜数',
  `status` varchar(20) COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'structured' COMMENT 'structured；预留 uploading/ready/failed',
  `duration_seconds` int NOT NULL DEFAULT '0' COMMENT '预计时长（秒）',
  `object_key` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `file_url` varchar(500) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `file_size` bigint NOT NULL DEFAULT '0',
  `sort_no` int NOT NULL DEFAULT '0',
  `create_time` datetime DEFAULT NULL,
  `update_time` datetime DEFAULT NULL,
  PRIMARY KEY (`video_episode_id`) USING BTREE,
  UNIQUE KEY `uk_video_ep` (`video_id`,`episode_no`) USING BTREE,
  KEY `idx_video` (`video_id`,`sort_no`) USING BTREE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='成片分集';

CREATE TABLE IF NOT EXISTS `sys_work_video_version` (
  `version_id` bigint NOT NULL AUTO_INCREMENT,
  `video_id` bigint NOT NULL,
  `version_no` int NOT NULL COMMENT 'v1/v2 的数字部分',
  `note` varchar(500) COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT '版本说明',
  `manifest_json` json DEFAULT NULL COMMENT '该版本集列表快照',
  `created_by` bigint NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`version_id`) USING BTREE,
  UNIQUE KEY `uk_video_version` (`video_id`,`version_no`) USING BTREE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='成片版本记录';
```

- [ ] **Step 2: 写存量库迁移脚本**

`B_20261202_001__work_video.sql` 用与 `B_20261130_002__work_character_tables.sql` 相同的头注释风格（说明适用范围与 `mysql < 文件` 执行方式），正文是上面三段 `CREATE TABLE IF NOT EXISTS`，末行 `SELECT IF(@fail = 0, 'PASS', 'FAIL') AS result;` 并把 `@fail` 初始化为 0。脚本必须可重复执行。

- [ ] **Step 3: 写三个领域对象**

按 Interfaces 中列出的属性生成 POJO。`SysWorkVideo` 继承 `com.smartscript.platform.common.core.domain.BaseEntity`（该模块既有域对象的写法），其余两个不继承（`SysWorkVideoVersion` 的 `createdBy`/`createdAt` 与 `BaseEntity` 的 `createBy`/`createTime` 语义不同，不要合并）。

- [ ] **Step 4: 编译验证**

Run: `mvn.cmd -q -pl smartscript-content -am -DskipTests compile`
Expected: BUILD SUCCESS

- [ ] **Step 5: 关闭任务**

Run: `mvn.cmd -q -pl smartscript-content -am test`
Expected: 现有测试全绿。不做 git commit（见 Global Constraints）。

---

### Task 2: 三个 Mapper 与 XML

**Files:**
- Create: `.../content/mapper/SysWorkVideoMapper.java`
- Create: `.../content/mapper/SysWorkVideoEpisodeMapper.java`
- Create: `.../content/mapper/SysWorkVideoVersionMapper.java`
- Create: `smart-script-backend/smartscript-content/src/main/resources/mapper/content/SysWorkVideoMapper.xml`
- Create: `.../resources/mapper/content/SysWorkVideoEpisodeMapper.xml`
- Create: `.../resources/mapper/content/SysWorkVideoVersionMapper.xml`

**Interfaces:**
- Consumes: Task 1 的三个领域对象。
- Produces:
  ```java
  // SysWorkVideoMapper
  SysWorkVideo selectVideoById(@Param("videoId") Long videoId);
  Map<String, Object> selectVideoRowById(@Param("videoId") Long videoId);
  List<Map<String, Object>> selectVideoRows(@Param("ownerId") Long ownerId,
                                            @Param("keyword") String keyword,
                                            @Param("status") String status);
  int insertVideo(SysWorkVideo video);
  int updateVideo(SysWorkVideo video);
  int softDeleteVideo(@Param("videoId") Long videoId);
  int countByNoPrefix(@Param("prefix") String prefix);
  Map<String, Object> selectStatistics(@Param("ownerId") Long ownerId);

  // SysWorkVideoEpisodeMapper
  List<SysWorkVideoEpisode> selectEpisodesByVideoId(@Param("videoId") Long videoId);
  List<Map<String, Object>> selectEpisodeRowsByVideoId(@Param("videoId") Long videoId);
  int deleteEpisodesByVideoId(@Param("videoId") Long videoId);
  int batchInsertEpisodes(@Param("episodes") List<SysWorkVideoEpisode> episodes);

  // SysWorkVideoVersionMapper
  List<Map<String, Object>> selectVersionRowsByVideoId(@Param("videoId") Long videoId);
  int selectMaxVersionNo(@Param("videoId") Long videoId);
  int insertVersion(SysWorkVideoVersion version);
  ```

- [ ] **Step 1: 写 `SysWorkVideoMapper.xml`**

`resultMap` 类型 `SysWorkVideo`，`<sql id="selectVideoColumns">` 覆盖 Task 1 的全部列。`selectVideoRowById` / `selectVideoRows` 返回 Map，**每一列都必须显式写成驼峰别名**（MyBatis 不会给 Map 做下划线转驼峰），并 `LEFT JOIN sys_work w ON v.work_id = w.work_id` 取 `w.title AS workTitle`；`selectVideoRows` 过滤 `v.owner_id = #{ownerId} AND v.is_deleted = 0`，`keyword` 用 `(v.title LIKE CONCAT('%',#{keyword},'%') OR w.title LIKE CONCAT('%',#{keyword},'%'))`，`status` 精确匹配，`ORDER BY v.update_time DESC, v.video_id DESC`。

`selectVideoRowById` 的列与 `selectVideoRows` 完全一致（同样别名的单行版本），供创建 / 同步 / 发布后返回详情使用。

`countByNoPrefix`：`SELECT COUNT(*) FROM sys_work_video WHERE video_no LIKE CONCAT(#{prefix}, '%')`。

`selectStatistics`：

```sql
SELECT
  COALESCE(SUM(CASE WHEN v.status = 'published' THEN 1 ELSE 0 END), 0) AS finishedCount,
  COALESCE(SUM(CASE WHEN v.status IN ('draft','revision','rejected','approved') THEN 1 ELSE 0 END), 0) AS producingCount,
  COALESCE(SUM(CASE WHEN v.status = 'reviewing' THEN 1 ELSE 0 END), 0) AS reviewingCount,
  COALESCE(SUM(v.duration_seconds), 0) AS totalDurationSeconds
FROM sys_work_video v
WHERE v.owner_id = #{ownerId} AND v.is_deleted = 0
```

`insertVideo` 用 `<trim prefix="(" suffix=")" suffixOverrides=",">` 动态列，`create_time`/`update_time` 写 `NOW()`，`useGeneratedKeys="true" keyProperty="videoId"`。`updateVideo` 只更新 `title / summary / cover_url / status / duration_seconds / episode_count / current_version_id / latest_review_id / published_at / update_by / update_time`，全部 `<if test="... != null">`（`status`、`duration_seconds`、`episode_count` 用非 null 判断，发布时 `published_at` 传值）。`softDeleteVideo` 更新 `is_deleted = 1, update_time = NOW()`。

- [ ] **Step 2: 写 `SysWorkVideoEpisodeMapper.xml`**

`selectEpisodesByVideoId` 返回实体，`ORDER BY episode_no ASC`。`selectEpisodeRowsByVideoId` 返回 Map，列全部显式驼峰别名：`videoEpisodeId, episodeNo, title, sourceChapterId, storyboardCount, durationSeconds, status`。`deleteEpisodesByVideoId` 是物理删除（集是派生数据，没有历史价值）。`batchInsertEpisodes` 用 `<foreach collection="episodes" item="e" separator=",">` 批量插入，`create_time`/`update_time` 写 `NOW()`。

- [ ] **Step 3: 写 `SysWorkVideoVersionMapper.xml`**

`selectVersionRowsByVideoId` 返回 Map，别名 `versionId, versionNo, note, createdAt`，`createdAt` 用 `DATE_FORMAT(created_at, '%Y-%m-%d %H:%i')`，`ORDER BY version_no DESC`。`selectMaxVersionNo` 返回 `COALESCE(MAX(version_no), 0)`。`insertVersion` 插入全部字段，`created_at` 用 `NOW()`。

- [ ] **Step 4: 编译验证**

Run: `mvn.cmd -q -pl smartscript-content -am -DskipTests compile`
Expected: BUILD SUCCESS

- [ ] **Step 5: 关闭任务**

Run: `mvn.cmd -q -pl smartscript-content -am test`
Expected: 全绿。不 commit。

---

### Task 3: 视频创建 / 列表 / 统计 / 详情

**Files:**
- Create: `.../content/dto/AppWorkVideoCreateDto.java`
- Create: `.../content/service/IAppWorkVideoService.java`
- Create: `.../content/service/impl/AppWorkVideoServiceImpl.java`
- Test: `smart-script-backend/smartscript-content/src/test/java/com/smartscript/platform/content/service/AppWorkVideoServiceQueryTest.java`

**Interfaces:**
- Consumes: Task 1 领域对象；Task 2 的三个 Mapper；既有 `SysWorkMapper.selectWorkById(Long)`、`SysWorkChapterMapper.selectChapterListByWorkId(SysWorkChapter)`、`SysWorkStoryboardMapper.selectByWorkId(Long)`、`SysWorkReviewRecordMapper`。
- Produces:
  ```java
  public interface IAppWorkVideoService {
      List<Map<String, Object>> listVideos(Long ownerId, String keyword, String status);
      Map<String, Object> videoStatistics(Long ownerId);
      Map<String, Object> createVideo(Long ownerId, AppWorkVideoCreateDto form);
      Map<String, Object> getVideoDetail(Long ownerId, Long videoId);
      // 其余方法见 Task 4 / Task 5
  }
  ```
  构造器签名（7 参，顺序固定）：
  ```java
  public AppWorkVideoServiceImpl(SysWorkVideoMapper videoMapper,
                                 SysWorkVideoEpisodeMapper episodeMapper,
                                 SysWorkVideoVersionMapper versionMapper,
                                 SysWorkMapper workMapper,
                                 SysWorkChapterMapper chapterMapper,
                                 SysWorkStoryboardMapper storyboardMapper,
                                 SysWorkReviewRecordMapper reviewRecordMapper)
  ```
  `AppWorkVideoCreateDto` 属性：`String title, summary; Long workId; List<Long> chapterIds`。

- [ ] **Step 1: 写失败测试**

`AppWorkVideoServiceQueryTest`（纯 Mockito，`@ExtendWith(MockitoExtension.class)` + `@Mock` 七个依赖 + `@InjectMocks`）：

```java
@Test
void create_按章节顺序建集并写v1版本() {
    // work authorId=7；章节列表返回 chapterNo=2/1 两个章节；storyboard 只覆盖 chapterId=11
    // 断言：video.status = "draft"；videoNo 以 "VD" + 当天 yyyyMMdd 开头；
    // episodes 顺序为 episodeNo 1,2 且 sourceChapterId 分别 11,12；
    // episode[0].title = 章节 11 的标题；episode[0].storyboardCount = 1；episode[1].storyboardCount = 0；
    // video.episodeCount = 2；version.versionNo = 1；version.note = "按分镜生成"；
    // version.manifestJson 含两个集号。
}

@Test
void create_非本人作品抛SecurityException()

@Test
void create_章节不属于该作品抛IllegalArgumentException()

@Test
void create_章节为空抛IllegalArgumentException()

@Test
void create_标题为空抛IllegalArgumentException()

@Test
void list_把关键词与状态原样传给Mapper()

@Test
void stats_无数据时四项都为0()

@Test
void detail_非本人抛SecurityException()

@Test
void detail_返回视频集版本审核记录与关联剧本()
```

预期时长估算规则（创建与同步共用）：对每个分镜 `content` 先 `replaceAll("<[^>]+>", "")` 再去空白，按 `每 3.5 字 1 秒` 折算，单集下限 30 秒；视频 `duration_seconds` 为各集之和。测试里用一个 70 字的分镜断言 `durationSeconds == 30`（70/3.5=20，低于下限）。

- [ ] **Step 2: 运行测试确认失败**

Run: `mvn.cmd -q -pl smartscript-content -am -Dtest=AppWorkVideoServiceQueryTest test`
Expected: 编译失败（`AppWorkVideoServiceImpl` 不存在）

- [ ] **Step 3: 实现 DTO、接口与服务的查询/创建部分**

实现要点：

- `requireOwnVideo(ownerId, videoId)`：`selectVideoById` 为 null 或 `isDeleted == 1` → `IllegalArgumentException("视频不存在")`；`ownerId` 不相等 → `SecurityException("无权访问该视频")`。
- `requireOwnWork(ownerId, workId)`：`workMapper.selectWorkById` 为 null → `IllegalArgumentException("作品不存在")`；`!ownerId.equals(work.getAuthorId())` → `SecurityException("无权访问该作品")`。
- `createVideo`：标题 `trim` 后为空 → `IllegalArgumentException("视频名称不能为空")`；`workId == null` → `IllegalArgumentException("请选择关联剧本")`；`chapterIds` 为空 → `IllegalArgumentException("请至少选择一个章节")`。用 `selectChapterListByWorkId(new SysWorkChapter(){{ setWorkId(workId); }})` 取全部章节建 `Map<Long, SysWorkChapter>`，任一 `chapterId` 不在其中 → `IllegalArgumentException("所选章节不属于该作品")`。按 `chapterNo` 升序生成集。`videoNo` = `"VD" + LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE) + String.format("%04d", videoMapper.countByNoPrefix(prefix) + 1)`。
- 写视频行（`status="draft"`、`episodeCount`、`durationSeconds`、`currentVersionId` 先留空）→ `episodeMapper.batchInsertEpisodes` → 建版本（`versionNo = 1`、`note = "按分镜生成"`、`manifestJson` 用 `new ObjectMapper().writeValueAsString(List.of(rowMap...))`，每项含 `episodeNo/title/sourceChapterId/storyboardCount`）→ 回写 `current_version_id` → 返回 `detail`。
- `listVideos` / `videoStatistics`：直接委托 Mapper，统计结果用 `LinkedHashMap` 归一化四个 key，值统一转 `int`/`long`（MySQL 可能返回 `BigDecimal` 或 `null`）。
- `getVideoDetail`：`requireOwnVideo` → 组装
  ```java
  Map<String,Object> data = new LinkedHashMap<>();
  data.put("video", videoMapper.selectVideoRowById(videoId));
  data.put("episodes", episodeMapper.selectEpisodeRowsByVideoId(videoId));
  data.put("versions", versionMapper.selectVersionRowsByVideoId(videoId));
  data.put("reviewRecords", reviewRecordMapper.selectByTarget("video", videoId)); // Task 5 补齐该 Mapper 方法；此步先返回空列表
  data.put("work", workSummary(video.getWorkId()));
  ```
  `workSummary` 为 null 时 `data.put("work", null)`。

- [ ] **Step 4: 运行测试确认通过**

Run: `mvn.cmd -q -pl smartscript-content -am -Dtest=AppWorkVideoServiceQueryTest test`
Expected: PASS

- [ ] **Step 5: 关闭任务**

Run: `mvn.cmd -q -pl smartscript-content -am test` → 全绿。不 commit。

---

### Task 4: 同步分镜 / 编辑 / 删除 / 发布 / 下架

**Files:**
- Modify: `.../content/service/IAppWorkVideoService.java`
- Modify: `.../content/service/impl/AppWorkVideoServiceImpl.java`
- Create: `.../content/dto/AppWorkVideoUpdateDto.java`
- Test: `.../content/service/AppWorkVideoServiceLifecycleTest.java`

**Interfaces:**
- Consumes: Task 3 的服务与私有方法（`requireOwnVideo`、`buildEpisodes`、`writeVersion`）。
- Produces（追加到接口）：
  ```java
  Map<String, Object> updateVideo(Long ownerId, Long videoId, AppWorkVideoUpdateDto form);
  void deleteVideo(Long ownerId, Long videoId);
  Map<String, Object> syncVideo(Long ownerId, Long videoId);
  Map<String, Object> publishVideo(Long ownerId, Long videoId);
  Map<String, Object> offlineVideo(Long ownerId, Long videoId);
  ```
  `AppWorkVideoUpdateDto` 属性：`String title, summary, coverUrl`。

- [ ] **Step 1: 写失败测试**

```java
@Test void sync_审核中禁止();                    // IllegalStateException("审核中，不能同步分镜")
@Test void sync_删除已不存在的章节并重排集号();     // 原集 1..3，章节 2 被删 → 剩 2 集，episodeNo 1,2
@Test void sync_写入新版本并更新当前版本();
@Test void update_审核中禁止();                  // IllegalStateException("审核中，不能修改视频")
@Test void update_只改标题简介封面();
@Test void delete_审核中或已发布禁止();            // 两种状态各断言一次
@Test void delete_草稿可删();
@Test void publish_非审核通过禁止();              // IllegalStateException("只有审核通过的视频可以发布")
@Test void publish_通过后置发布状态与时间();
@Test void offline_仅已发布可下架();
@Test void offline_下架后可再次发布();
```

- [ ] **Step 2: 运行测试确认失败**

Run: `mvn.cmd -q -pl smartscript-content -am -Dtest=AppWorkVideoServiceLifecycleTest test`
Expected: 编译失败

- [ ] **Step 3: 实现五个方法**

- `updateVideo`：`requireOwnVideo` → 若 `status == "reviewing"` 抛 `IllegalStateException("审核中，不能修改视频")` → 标题有值则 trim 后非空校验 → 构造只带变化字段的 `SysWorkVideo`（`videoId` 必填）→ `updateVideo` → 返回 `getVideoDetail`。
- `syncVideo`：`requireOwnVideo` → `status` 不在 `Set.of("draft","revision","rejected")` 抛 `IllegalStateException("审核中，不能同步分镜")`（`approved/published` 用另一句 `"审核通过后不能同步分镜，请先下架"`，`offline` 也允许同步）→ 重新按 `updateVideo` 的同一套逻辑生成集：以**当前视频已有集的 `source_chapter_id` 集合**为准，过滤掉剧本中已不存在的章节，再按章节 `chapterNo` 升序重排为 1..N → `deleteEpisodesByVideoId` + `batchInsertEpisodes` → 写新版本（`versionNo = maxVersionNo + 1`，`note = "分镜同步"`）→ 回写 `episode_count`、`duration_seconds`、`current_version_id` → 返回详情。
- `deleteVideo`：`requireOwnVideo` → `reviewing` 或 `published` 抛 `IllegalStateException("审核中或已发布的视频不能删除")` → `softDeleteVideo`。
- `publishVideo`：`requireOwnVideo` → `status != "approved"` 抛 `IllegalStateException("只有审核通过的视频可以发布")` → 更新 `status="published"`、`publishedAt=new Date()` → 返回详情。
- `offlineVideo`：`requireOwnVideo` → `status != "published"` 抛 `IllegalStateException("只有已发布的视频可以下架")` → 更新 `status="offline"` → 返回详情。

- [ ] **Step 4: 运行测试确认通过**

Run: `mvn.cmd -q -pl smartscript-content -am -Dtest=AppWorkVideoServiceLifecycleTest test`
Expected: PASS

- [ ] **Step 5: 关闭任务**

Run: `mvn.cmd -q -pl smartscript-content -am test` → 全绿。不 commit。

---

### Task 5: 提交审核与审核记录查询

**Files:**
- Modify: `.../content/mapper/SysWorkReviewRecordMapper.java`
- Modify: `smart-script-backend/smartscript-content/src/main/resources/mapper/content/SysWorkReviewRecordMapper.xml`
- Modify: `.../content/service/IAppWorkVideoService.java`
- Modify: `.../content/service/impl/AppWorkVideoServiceImpl.java`
- Test: `.../content/service/AppWorkVideoServiceReviewTest.java`

**Interfaces:**
- Consumes: Task 2 `SysWorkVideoEpisodeMapper.selectEpisodesByVideoId`；既有 `SysWorkReviewRecordMapper.insertRecord` / `countTodayByPrefix`。
- Produces:
  ```java
  // SysWorkReviewRecordMapper 新增（不改动既有 work 专用方法）
  List<SysWorkReviewRecord> selectByTarget(@Param("targetType") String targetType,
                                           @Param("targetId") Long targetId);
  int countPendingByTarget(@Param("targetType") String targetType,
                           @Param("targetId") Long targetId);

  // IAppWorkVideoService 追加
  Map<String, Object> submitReview(Long ownerId, Long videoId);
  List<Map<String, Object>> listReviewRecords(Long ownerId, Long videoId);
  ```

- [ ] **Step 1: 写失败测试**

```java
@Test void submitReview_无集时报错();                 // IllegalStateException("视频还没有集，不能提交审核")
@Test void submitReview_已有进行中审核时报错();        // IllegalStateException("视频正在审核中，请勿重复提交")
@Test void submitReview_写审核记录并置审核中();
   // 断言 insertRecord 的 targetType="video"、targetId=videoId、submitterId=ownerId、
   // status="pending"、reviewResult="pending"；并 verify updateVideo 带 status="reviewing" 与 latestReviewId
@Test void submitReview_非本人抛SecurityException();
@Test void submitReview_草稿以外可提交();              // revision / rejected 各一次
@Test void reviewRecords_非本人抛SecurityException();
@Test void reviewRecords_返回本视频记录();
```

- [ ] **Step 2: 运行测试确认失败**

Run: `mvn.cmd -q -pl smartscript-content -am -Dtest=AppWorkVideoServiceReviewTest test`
Expected: 编译失败

- [ ] **Step 3: 扩展内容模块的审核记录 Mapper**

在 `SysWorkReviewRecordMapper.xml` 新增两条 `<select>`，**不要改动现有 `selectByWorkId` 等写死 `target_type='work'` 的语句**：

```xml
<select id="selectByTarget" resultMap="SysWorkReviewRecordResult">
    SELECT review_id, review_no, target_type, target_id, submitter_id, review_result,
           status, ai_result, review_opinion, reviewer_id, review_end_time,
           create_by, created_at, update_by, update_time, remark
    FROM sys_review_record
    WHERE target_type = #{targetType} AND target_id = #{targetId}
    ORDER BY created_at DESC
</select>

<select id="countPendingByTarget" resultType="int">
    SELECT COUNT(*) FROM sys_review_record
    WHERE target_type = #{targetType} AND target_id = #{targetId}
      AND status IN ('pending', 'ai_reviewing')
</select>
```

（列名以 `SysWorkReviewRecordMapper.xml` 既有 `resultMap` 实际映射为准；若既有语句别名不同，沿用其别名。）

- [ ] **Step 4: 实现提交审核与记录查询**

- `submitReview`：`requireOwnVideo` → `selectEpisodesByVideoId` 为空 → `IllegalStateException("视频还没有集，不能提交审核")` → `status` 不在 `Set.of("draft","revision","rejected")` → `IllegalStateException("当前状态不能提交审核")` → `countPendingByTarget("video", videoId) > 0` → `IllegalStateException("视频正在审核中，请勿重复提交")` → 生成 `reviewNo = "RV" + BASIC_ISO_DATE + String.format("%03d", reviewRecordMapper.countTodayByPrefix(prefix) + 1)`，写 `SysWorkReviewRecord`（`targetType="video"`、`targetId=videoId`、`submitterId=ownerId`、`status="pending"`、`reviewResult="pending"`）→ `updateVideo` 带 `status="reviewing"`、`latestReviewId=record.getReviewId()` → 返回 `Map.of("reviewId", id)`。
- `listReviewRecords`：`requireOwnVideo` → 把 `selectByTarget("video", videoId)` 映射为 `{reviewId, reviewNo, status, reviewResult, reviewOpinion, createdAt}`（`createdAt` 用 `SimpleDateFormat("yyyy-MM-dd HH:mm").format(...)`，`createdAt` 为 null 时跳过）→ 直接作为 `getVideoDetail` 的 `reviewRecords` 值使用。

- [ ] **Step 5: 运行测试确认通过**

Run: `mvn.cmd -q -pl smartscript-content -am -Dtest=AppWorkVideoServiceReviewTest test`
Expected: PASS

- [ ] **Step 6: 关闭任务**

Run: `mvn.cmd -q -pl smartscript-content -am test` → 全绿。不 commit。

---

### Task 6: 视频 App 接口控制器

**Files:**
- Create: `.../content/controller/app/AppWorkVideoController.java`
- Test: `smart-script-backend/smartscript-content/src/test/java/com/smartscript/platform/content/controller/app/AppWorkVideoControllerTest.java`

**Interfaces:**
- Consumes: `IAppWorkVideoService`（Task 3/4/5 全部方法）、`IdentityProvider.currentUserId()`、`AppApiResponse.ok/fail`、`AppUserWorkUnauthorizedException`。
- Produces: HTTP 契约（前端依赖，不可改名）：

| 方法 | 路径 | 返回 data |
|---|---|---|
| GET | `/api/v1/content/videos?keyword=&status=` | 视频行数组 |
| GET | `/api/v1/content/videos/stats` | `{finishedCount, producingCount, reviewingCount, totalDurationSeconds}` |
| POST | `/api/v1/content/videos` | 详情对象 |
| GET | `/api/v1/content/videos/{videoId}` | 详情对象 |
| PUT | `/api/v1/content/videos/{videoId}` | 详情对象 |
| DELETE | `/api/v1/content/videos/{videoId}` | 无 |
| POST | `/api/v1/content/videos/{videoId}/sync` | 详情对象 |
| POST | `/api/v1/content/videos/{videoId}/submit-review` | `{reviewId}` |
| POST | `/api/v1/content/videos/{videoId}/publish` | 详情对象 |
| POST | `/api/v1/content/videos/{videoId}/offline` | 详情对象 |
| GET | `/api/v1/content/videos/{videoId}/review-records` | 审核记录数组 |

详情对象固定为 `{video, episodes, versions, reviewRecords, work}`。

- [ ] **Step 1: 写失败测试**

直接 `new AppWorkVideoController(mockService, mockIdentityProvider)`：

```java
@Test void list_未登录返回401();
@Test void list_返回service结果();
@Test void detail_越权异常映射为404();       // service 抛 SecurityException → code 404
@Test void create_参数错误映射为400();        // service 抛 IllegalArgumentException → code 400
@Test void submitReview_状态错误映射为400();  // IllegalStateException → code 400
@Test void delete_成功返回200();
```

断言 `AppApiResponse` 的 `code` 字段，不依赖 HTTP 状态码（与本模块既有控制器测试一致）。

- [ ] **Step 2: 运行测试确认失败**

Run: `mvn.cmd -q -pl smartscript-content -am -Dtest=AppWorkVideoControllerTest test`
Expected: 编译失败

- [ ] **Step 3: 实现控制器**

结构完全比照 `AppUserWorkController`：`@RestController` + `@PreAuthorize("@contentAuthorAccess.allowed()")` + `@RequestMapping("/api/v1/content/videos")`，常量 `CODE_UNAUTHORIZED=401`、`CODE_BAD_REQUEST=400`、`CODE_NOT_FOUND=404`，私有 `requireLogin()`。每个方法 `try { ... } catch (IllegalArgumentException e) { return fail(400, e.getMessage()); } catch (IllegalStateException e) { return fail(400, e.getMessage()); } catch (SecurityException e) { return fail(404, e.getMessage()); }`。字面路径 `/stats` 与 `/{videoId}` 并存时 Spring 优先匹配 `/stats`，无需额外顺序处理。

- [ ] **Step 4: 运行测试确认通过**

Run: `mvn.cmd -q -pl smartscript-content -am -Dtest=AppWorkVideoControllerTest test`
Expected: PASS

- [ ] **Step 5: 关闭任务**

Run: `mvn.cmd -q -pl smartscript-content -am test` → 全绿。不 commit。

---

### Task 7: 审核目标处理器接口与 ReviewService 路由

**Files:**
- Create: `smart-script-backend/smartscript-review/src/main/java/com/smartscript/platform/review/service/ReviewTargetHandler.java`
- Modify: `smart-script-backend/smartscript-review/src/main/java/com/smartscript/platform/review/service/ReviewService.java`（`operateReview` 内、作品分支之后）
- Test: `.../review/service/ReviewTargetRoutingTest.java`

**Interfaces:**
- Consumes: `ReviewRecord` 的 `targetType` / `targetId` / `status`。
- Produces:
  ```java
  package com.smartscript.platform.review.service;

  public interface ReviewTargetHandler {
      String targetType(); // "video"
      void onReviewStatusChanged(ReviewRecord record, String from, String to, Long reviewId);
  }
  ```
  `ReviewService` 新增字段：
  ```java
  @Autowired(required = false)
  private List<ReviewTargetHandler> targetHandlers = List.of();
  ```
  私有方法 `ReviewTargetHandler handlerFor(String targetType)`（返回首个 `targetType().equals(targetType)` 的处理器，找不到返回 null）。

- [ ] **Step 1: 写失败测试**

`ReviewTargetRoutingTest` 用 `@ExtendWith(MockitoExtension.class)`，`@InjectMocks ReviewService`，`@Mock ReviewRecordMapper` / `ReviewWorkContentMapper` / `ReviewLogMapper`，并手工 `ReflectionTestUtils.setField(reviewService, "targetHandlers", List.of(handler))`：

```java
@Test void video目标调用处理器();
   // record.targetType="video", status="pending" → operate("approved")
   // verify handler.onReviewStatusChanged(record, "pending", "approved", reviewId)
@Test void work目标不调用处理器();
   // targetType="work" → verify(handler, never())
@Test void 没有处理器时不影响返回();   // targetType="video", targetHandlers=List.of() → code 200
@Test void 处理器抛异常时不被吞掉();   // 期望异常向上抛出（让运维看到 5xx 而不是静默失败）
```

- [ ] **Step 2: 运行测试确认失败**

Run: `mvn.cmd -q -pl smartscript-review -am -Dtest=ReviewTargetRoutingTest test`
Expected: 编译失败

- [ ] **Step 3: 实现接口与路由**

在 `operateReview` 的现有 `if ("approved".equals(status) && "work".equals(before.getTargetType()) ...) publishApprovedEvent(...)` 之后、写 `ReviewLog` 之前插入：

```java
if (!"work".equals(before.getTargetType()) && before.getTargetId() != null) {
    ReviewTargetHandler handler = handlerFor(before.getTargetType());
    if (handler != null) {
        handler.onReviewStatusChanged(before, from, status, reviewId);
    }
}
```

作品分支的 `applyChapterReviewResult` 与 `publishApprovedEvent` 一行都不改。处理器只按 `targetType()` 路由，不做 `instanceof` 判断。

- [ ] **Step 4: 运行测试确认通过**

Run: `mvn.cmd -q -pl smartscript-review -am -Dtest=ReviewTargetRoutingTest test`
Expected: PASS

- [ ] **Step 5: 回归作品审核**

Run: `mvn.cmd -q -pl smartscript-review -am -Dtest=ReviewServiceTest test`
Expected: PASS（作品行为未变）

- [ ] **Step 6: 关闭任务**

Run: `mvn.cmd -q -pl smartscript-review -am test` → 全绿。不 commit。

---

### Task 8: VideoReviewTargetHandler（内容模块实现回写）

**Files:**
- Create: `.../content/service/handler/VideoReviewTargetHandler.java`
- Test: `.../content/service/handler/VideoReviewTargetHandlerTest.java`

**Interfaces:**
- Consumes: Task 7 的 `ReviewTargetHandler`；Task 2 的 `SysWorkVideoMapper`。
- Produces: `@Component` 的 `VideoReviewTargetHandler implements ReviewTargetHandler`；`targetType()` 返回 `"video"`。构造器只依赖 `SysWorkVideoMapper`。

- [ ] **Step 1: 写失败测试**

```java
@Test void approved_置为approved();
@Test void revision_置为revision();
@Test void rejected_置为rejected();
@Test void pending或其他状态不改动();     // verifyNoInteractions(videoMapper) 或 never
@Test void targetId为空不改动();
@Test void 视频不存在时静默跳过();          // selectVideoById 返回 null，不抛异常
```

测试里构造 `ReviewRecord`，`targetType="video"`、`targetId=9L`、`status="pending"`，调用 `onReviewStatusChanged(record, "pending", "approved", 31L)`，捕获传给 `updateVideo` 的 `SysWorkVideo` 断言 `videoId` 与 `status`。

- [ ] **Step 2: 运行测试确认失败**

Run: `mvn.cmd -q -pl smartscript-content -am -Dtest=VideoReviewTargetHandlerTest test`
Expected: 编译失败

- [ ] **Step 3: 实现处理器**

`onReviewStatusChanged`：`record.getTargetId() == null` 直接返回；`"approved"/"revision"/"rejected"` 之外的 `to` 直接返回；`videoMapper.selectVideoById(targetId)` 为 null 或 `isDeleted==1` 直接返回；构造 `SysWorkVideo`（`videoId` + 映射后的 `status`）调用 `videoMapper.updateVideo`。

- [ ] **Step 4: 运行测试确认通过**

Run: `mvn.cmd -q -pl smartscript-content -am -Dtest=VideoReviewTargetHandlerTest test`
Expected: PASS

- [ ] **Step 5: 关闭任务**

Run: `mvn.cmd -q -pl smartscript-content -am test` → 全绿。不 commit。

---

### Task 9: 审核列表 JOIN 与审核内容视频分支

**Files:**
- Modify: `smart-script-backend/smartscript-review/src/main/resources/mapper/ReviewRecordMapper.xml`（`selectReviewRecordVo` 与 `resultMap`）
- Modify: `smart-script-backend/smartscript-review/src/main/java/com/smartscript/platform/review/domain/ReviewRecord.java`（新增 `linkedWorkTitle`、`episodeCount`）
- Modify: `.../review/domain/ReviewRecord.java` 的 `resultMap` 对应项
- Modify: `.../review/mapper/ReviewWorkContentMapper.java`
- Modify: `smart-script-backend/smartscript-review/src/main/resources/mapper/ReviewWorkContentMapper.xml`
- Modify: `.../review/service/ReviewService.java`（`selectReviewContent`）
- Test: `.../review/service/ReviewServiceVideoContentTest.java`

**Interfaces:**
- Consumes: `sys_work_video` / `sys_work_video_episode` / `sys_work` / `sys_work_storyboard` / `sys_work_character` 表。
- Produces:
  ```java
  // ReviewWorkContentMapper 新增
  Map<String, Object> selectVideoContent(@Param("videoId") Long videoId);
  List<Map<String, Object>> selectVideoEpisodes(@Param("videoId") Long videoId);
  List<Map<String, Object>> selectVideoStoryboards(@Param("workId") Long workId);
  ```
  `ReviewService.selectReviewContent` 在 `record == null || targetId == null` 判空之后立即分支：
  ```java
  if ("video".equals(record.getTargetType())) {
      Map<String, Object> data = new LinkedHashMap<>();
      data.put("reviewId", reviewId);
      data.put("targetType", "video");
      data.put("video", reviewWorkContentMapper.selectVideoContent(record.getTargetId()));
      data.put("episodes", reviewWorkContentMapper.selectVideoEpisodes(record.getTargetId()));
      Map<String, Object> video = (Map<String, Object>) data.get("video");
      Object workId = video == null ? null : video.get("workId");
      data.put("storyboards", workId instanceof Number ? reviewWorkContentMapper.selectVideoStoryboards(((Number) workId).longValue()) : List.of());
      return data;
  }
  ```

- [ ] **Step 1: 写失败测试**

```java
@Test void selectReviewContent_video返回视频集与分镜();
@Test void selectReviewContent_video无关联剧本时storyboards为空();
@Test void selectReviewContent_work仍走原分支();   // 用既有 ReviewWorkContentTest 的断言方式，确保未回归
```

- [ ] **Step 2: 运行测试确认失败**

Run: `mvn.cmd -q -pl smartscript-review -am -Dtest=ReviewServiceVideoContentTest test`
Expected: FAIL（`selectReviewContent` 返回的工作内容为 null/空）

- [ ] **Step 3: 改审核列表 SQL**

`ReviewRecordMapper.xml` 的 `selectReviewRecordVo` 改为：

```sql
SELECT r.review_id, r.target_type, r.target_id, r.status, r.ai_result,
       r.review_opinion, r.reviewer_id, r.review_end_time,
       r.create_by, r.created_at, r.update_by, r.update_time, r.remark,
       COALESCE(w.title, v.title) AS work_title,
       w.work_type,
       COALESCE(vw.title, '') AS linked_work_title,
       COALESCE(v.episode_count, 0) AS episode_count,
       u.nick_name AS author_name,
       COALESCE(w.author_id, v.owner_id) AS user_id,
       CAST(JSON_EXTRACT(r.ai_result, '$.score') AS UNSIGNED) AS ai_score
FROM sys_review_record r
LEFT JOIN sys_work w ON r.target_id = w.work_id AND r.target_type = 'work'
LEFT JOIN sys_work_video v ON r.target_id = v.video_id AND r.target_type = 'video'
LEFT JOIN sys_work vw ON v.work_id = vw.work_id
LEFT JOIN sys_user u ON u.user_id = COALESCE(w.author_id, v.owner_id)
```

`resultMap` 增 `<result property="linkedWorkTitle" column="linked_work_title"/>` 与 `<result property="episodeCount" column="episode_count"/>`。列表筛选、排序、`targetType` 条件保持不变。

- [ ] **Step 4: 加审核内容查询**

`ReviewWorkContentMapper.xml` 新增三条查询（全部显式驼峰别名）：

- `selectVideoContent`：`videoId, videoNo, title, coverUrl, summary, status, episodeCount, durationSeconds, workId, workTitle`，`LEFT JOIN sys_work w ON v.work_id = w.work_id`，`v.is_deleted = 0`。
- `selectVideoEpisodes`：`episodeNo, title, storyboardCount, durationSeconds`，`ORDER BY episode_no ASC`。
- `selectVideoStoryboards`：`SELECT c.chapter_no AS chapterNo, s.chapter_title AS chapterTitle, s.content AS content FROM sys_work_storyboard s LEFT JOIN sys_work_chapter c ON s.chapter_id = c.chapter_id WHERE s.work_id = #{workId} AND s.is_deleted = 0 ORDER BY c.chapter_no ASC, s.storyboard_id ASC`。`content` 在 Java 侧用 `ReviewContentText.plain(...)` 去标签（与该文件既有作品章节处理一致）。

- [ ] **Step 5: 运行测试确认通过**

Run: `mvn.cmd -q -pl smartscript-review -am -Dtest=ReviewServiceVideoContentTest test`
Expected: PASS

- [ ] **Step 6: 关闭任务**

Run: `mvn.cmd -q -pl smartscript-review -am test` → 全绿（含 `ReviewServiceTest`、`ReviewWorkContentTest`）。不 commit。

---

### Task 10: PC 审核工作台视频页签

**Files:**
- Modify: `smart-script-web/src/views/copyright/ReviewWorkbench.vue`
- Modify: `smart-script-web/src/views/copyright/ReviewWorkContentPanel.vue`

**Interfaces:**
- Consumes: `GET /api/v1/admin/review/list`（已支持 `targetType` 筛选）、`GET /api/v1/admin/review/content/{reviewId}`（Task 9 返回 `{reviewId, targetType:'video', video, episodes, storyboards}`）、`POST /api/v1/admin/review/operate`。
- Produces: 页面状态 `reviewTarget` 取值 `'work' | 'storyboard' | 'video'`。

- [ ] **Step 1: 加第三个目标页签**

在现有两个 `el-radio-button`（作品 / 分镜）之后，按完全相同的写法加一个值为 `video`、文案「视频审核」的按钮。标题三元表达式扩为三支：`video` → 「视频审核」，`storyboard` → 「分镜审核」，其余 → 「作品审核」。

- [ ] **Step 2: 让列表请求带 targetType**

`buildQuery()` 增加：`if (reviewTarget.value === 'video') query.targetType = 'video'`。切页签时沿用现有 `loadWorks()` 触发逻辑（`reviewTarget` 变化即重新加载）。

- [ ] **Step 3: 调整表格列**

- 「作品名称」列 label 改为 `reviewTarget === 'video' ? '视频名称' : '作品名称'`，`prop` 仍是 `workTitle`。
- 「类型」列、 「AI评分」列加 `v-if="reviewTarget !== 'video'"`。
- 新增「关联剧本」列，`v-if="reviewTarget === 'video'"`，`prop="linkedWorkTitle"`，空值显示 `—`。
- 新增「集数」列，`v-if="reviewTarget === 'video'"`，`prop="episodeCount"`，渲染 `${row.episodeCount} 集`。
- 列顺序（视频）：编号 / 视频名称 / 关联剧本 / 创作者 / 集数 / 提交时间 / 状态 / 操作。

- [ ] **Step 4: 审核详情与操作沿用现有链路**

`handleReview` / `handleDetail` 对 `video` 与 `work` 走同一条 `loadReviewContent(reviewId)`，不需要新接口。审核操作弹窗的通过 / 驳回 / 发回修改继续 POST `/api/v1/admin/review/operate`，请求体不变。

- [ ] **Step 5: 在内容面板加视频分支**

`ReviewWorkContentPanel.vue` 新增 `const isVideo = computed(() => props.content?.targetType === 'video')`，并在现有三分支之前加：

```vue
<template v-if="isVideo">
  <section class="review-video-meta">
    <h4>{{ content.video?.title }}</h4>
    <p>关联剧本：{{ content.video?.workTitle || '—' }} · {{ content.video?.episodeCount || 0 }} 集 · 预计 {{ formatDuration(content.video?.durationSeconds) }}</p>
    <p v-if="content.video?.summary">{{ content.video.summary }}</p>
  </section>
  <table class="review-video-episodes">
    <thead><tr><th>集号</th><th>标题</th><th>分镜数</th><th>预计时长</th></tr></thead>
    <tbody>
      <tr v-for="ep in content.episodes" :key="ep.episodeNo">
        <td>第 {{ ep.episodeNo }} 集</td><td>{{ ep.title || '—' }}</td>
        <td>{{ ep.storyboardCount }}</td><td>{{ formatDuration(ep.durationSeconds) }}</td>
      </tr>
    </tbody>
  </table>
  <section v-if="content.storyboards?.length" class="review-video-storyboards">
    <article v-for="(row, i) in content.storyboards" :key="i">
      <h5>第 {{ row.chapterNo }} 章 {{ row.chapterTitle }}</h5>
      <p>{{ row.content }}</p>
    </article>
  </section>
  <p v-else class="empty-note">该视频关联的剧本还没有分镜内容。</p>
</template>
```

`formatDuration` 在组件内实现为 `s => (!s ? '—' : s >= 3600 ? \`${Math.floor(s/3600)}:${String(Math.floor(s%3600/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}\` : \`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}\`)`（不要从创作者端 import）。样式沿用组件内已有 class 命名习惯，不新增全局样式。

- [ ] **Step 6: 验证**

Run: `cd smart-script-web && npm run gate`
Expected: 测试与构建均通过

- [ ] **Step 7: 关闭任务**

不 commit。

---

### Task 11: 创作者端视频 API 与工具函数

**Files:**
- Modify: `smart-script-web-user/src/api/creator.js`
- Create: `smart-script-web-user/src/utils/video.js`
- Test: `smart-script-web-user/tests/video.test.js`

**Interfaces:**
- Consumes: `request` / `data` / `asList`（已在 `creator.js` 内）。
- Produces:
  ```js
  // api/creator.js 追加
  export const listVideos = params => ...            // { keyword, status }
  export const getVideoStats = () => data('/api/v1/content/videos/stats')
  export const createVideo = form => ...             // { title, summary, workId, chapterIds }
  export const getVideo = id => data(videoPath(id))
  export const updateVideo = (id, form) => ...       // { title, summary, coverUrl }
  export const deleteVideo = id => ...
  export const syncVideo = id => ...
  export const submitVideoReview = id => ...
  export const publishVideo = id => ...
  export const offlineVideo = id => ...
  export const listVideoReviewRecords = async id => asList(await data(videoPath(id) + '/review-records'))
  export const listWorkCharacters = async workId => asList(await data(`/api/v1/content/works/${encodeURIComponent(workId)}/characters`))

  // utils/video.js
  export const videoStates = { draft, reviewing, approved, revision, rejected, published, offline }
  export const videoStateOf = status => videoStates[status] || fallback
  export const formatDuration = seconds => string
  export const ledgerLines = text => string[]
  export const characterAppearances = (characters, storyboards) => Array<{characterId, name, roleType, intro, count}>
  ```

- [ ] **Step 1: 写失败测试**

`tests/video.test.js` 用 `node:test` + `node:assert/strict`：

```js
test('七种状态都有中文文案', () => {
  assert.equal(videoStateOf('draft').label, '草稿')
  assert.equal(videoStateOf('reviewing').label, '审核中')
  assert.equal(videoStateOf('approved').label, '审核通过')
  assert.equal(videoStateOf('revision').label, '待修改')
  assert.equal(videoStateOf('rejected').label, '待修改')
  assert.equal(videoStateOf('published').label, '已发布')
  assert.equal(videoStateOf('offline').label, '已下架')
})
test('未知状态回落到安全文案', () => { assert.equal(videoStateOf('weird').label, '状态待确认') })
test('时长格式化', () => {
  assert.equal(formatDuration(0), '—')
  assert.equal(formatDuration(90), '1:30')
  assert.equal(formatDuration(3600), '1:00:00')
})
test('台账自由文本按行拆分并去空行', () => {
  assert.deepEqual(ledgerLines('青铜灯：照亮前路\n\n  玉佩：母亲遗物  \n'), ['青铜灯：照亮前路', '玉佩：母亲遗物'])
  assert.deepEqual(ledgerLines(''), [])
})
test('人物出场次数按分镜正文统计，未出场保留为0', () => {
  const characters = [{ characterId: 1, name: '沈砚' }, { characterId: 2, name: '柳娘' }]
  const storyboards = [{ content: '沈砚推门而入，沈砚没有回头。' }, { content: '柳娘点灯。' }]
  const rows = characterAppearances(characters, storyboards)
  assert.equal(rows.find(r => r.name === '沈砚').count, 2)
  assert.equal(rows.find(r => r.name === '柳娘').count, 1)
  assert.equal(characterAppearances(characters, []).every(r => r.count === 0), true)
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd smart-script-web-user && node --test tests/video.test.js`
Expected: FAIL（`utils/video.js` 不存在）

- [ ] **Step 3: 实现 `utils/video.js`**

- `videoStates` 每项 `{ label, tone, stamp }`，`tone` 复用 `workStates` 的取值（`off/wait/ok/bad`），`stamp` 取 `draft/review/revise/passed`；`approved` 用 `{ label:'审核通过', tone:'ok', stamp:'passed' }`；`published` 用 `{ label:'已发布', tone:'ok', stamp:'published' }`；`offline` 用 `{ label:'已下架', tone:'off', stamp:'draft' }`。
- `formatDuration`：`!seconds` → `'—'`；`<3600` → `m:ss`；否则 `h:mm:ss`。
- `ledgerLines`：按 `/[\r\n]+/` 拆分、`trim`、过滤空串、去掉以 `#` 开头的注释行。
- `characterAppearances`：`storyboards.map(s => s.content || '').join('\n')`，用 `text.split(name).length - 1` 计数（`name` 为空则计 0），按 `count` 降序、同数按原名顺序。

- [ ] **Step 4: 实现 `creator.js` 的视频接口**

`videoPath = id => '/api/v1/content/videos/' + encodeURIComponent(id)`。`listVideos` 用 `URLSearchParams` 只拼非空 `keyword`/`status`，返回 `asList(await data(...))`（后端返回纯数组，`asList` 兼容）。所有写操作严格按 Interfaces 里的 method/body。

- [ ] **Step 5: 运行测试确认通过**

Run: `cd smart-script-web-user && node --test tests/video.test.js`
Expected: PASS

- [ ] **Step 6: 关闭任务**

Run: `cd smart-script-web-user && npm test` → 全绿。不 commit。

---

### Task 12: 列表页 `VideosPanel.vue` 与 `VideoCard.vue`

**Files:**
- Rewrite: `smart-script-web-user/src/views/works/VideosPanel.vue`
- Create: `smart-script-web-user/src/views/works/videos/VideoCard.vue`

**Interfaces:**
- Consumes: `usePortal()` 的 `api`、`canCreate`、`openPanel`、`handleError`；`listVideos` / `getVideoStats`；`avatarUrl`；`friendlyErrorMessage`；`LoadState`、`WorkPager`、`useWorkPageSize`；`videoStateOf` / `formatDuration`。
- Produces: `<VideoCard :video="video" @open="openVideo" />`；列表页对外只用路由跳转，无 emit。

- [ ] **Step 1: 写列表页**

页面结构照搬 `index.vue` 的剧本页骨架（页头 + 统计条 + 列表 + 分页），文案：

- 页头：`创作 · 视频` / `视频` / `由剧本分镜生成的成片目录：选择章节生成集，提交审核后由平台审核。` / 右侧按钮「新建视频」（`canCreate` 为 false 时 disabled）。
- 统计条四项：`成片`（`finishedCount`）、`制作中`（`producingCount`）、`待审核`（`reviewingCount`）、`总时长`（`formatDuration(totalDurationSeconds)`）。单位：前三个加 `<small> 部</small>`，总时长不加。
- 筛选：`keyword` 输入框（占位「视频名称或关联剧本」）+ `status` 下拉（全部/草稿/审核中/审核通过/待修改/已发布/已下架）+ 重置按钮。筛选是**客户端过滤**（数据量小），不重新请求，与剧本页一致。
- 卡片网格：`<div class="worklist"><VideoCard v-for="video in pageVideos" :key="video.videoId" :video="video" @open="openVideo" /></div>`，空态文案：有数据但筛选无结果 →「没有找到符合当前筛选的视频」；无数据 →「还没有成片，从关联剧本的章节生成第一部。」
- 新建：`router.push('/works/videos/create')`；卡片点击：`router.push('/works/videos/' + video.videoId)`。
- `Data` 加载：`onMounted` 并行 `Promise.all([api.value.listVideos(), api.value.getVideoStats()])`，任一项失败调 `handleError` 并展示 `LoadState` 错误态。
- 分页：`useWorkPageSize()` + `WorkPager`，`pageSize` 变化时 `page = 1`。

- [ ] **Step 2: 写卡片组件**

`VideoCard.vue` 的根元素是 `<button type="button" class="workitem">`，复用全局 `.work-cover` / `.stamp` / `.work-copy` / `.work-title` / `.work-synopsis` / `.work-foot`：

- 封面区：有 `coverUrl` 时 `<img>`（`@error` 回退到占位），否则 `<span class="script-slip">{{ video.title }}</span>` + `<span class="bg-glyph">{{ video.title?.slice(0,1) }}</span>`。
- 印章：`<span class="stamp" :data-s="state.stamp">{{ state.label }}</span>`。
- 标题：`<h3>《{{ video.title }}》</h3>`；类型行显示 `{{ video.workTitle ? '关联 · ' + video.workTitle : '未关联剧本' }}`。
- 简介：`video.summary || '尚未填写简介。'`。
- 脚注：`{{ video.episodeCount }} 集 · {{ formatDuration(video.durationSeconds) }} · 更新于 {{ video.updatedAt }}`，右侧操作文案用 `state.action`（在 `utils/video.js` 的 `videoStates` 里补 `action`：草稿「提交审核」、审核中「查看进度」、审核通过「发布」、待修改「修改并重新提交」、已发布「查看详情」、已下架「查看详情」）。
- 卡片内的 scoped 样式只写与 `index.vue` 不同的部分（图片比例 16/9 而非 3/4，`min-height: 200px`），`.worklist` 的三列栅格定义写在 `VideosPanel.vue` 的 scoped 样式里（与 `index.vue` 的 `@media` 断点一致：1180px→2 列，720px→1 列）。

- [ ] **Step 3: 验证构建**

Run: `cd smart-script-web-user && npm run build`
Expected: 构建通过，无 `SassError` / 未解析导入

- [ ] **Step 4: 关闭任务**

不 commit。

---

### Task 13: 新建页 `VideoCreate.vue`

**Files:**
- Create: `smart-script-web-user/src/views/works/videos/VideoCreate.vue`

**Interfaces:**
- Consumes: `usePortal()` 的 `api`、`canCreate`、`handleError`；`listWorks`、`getWork`、`createVideo`；`friendlyErrorMessage`。
- Produces: 路由 `/works/videos/create`（Task 15 注册）。

- [ ] **Step 1: 写三步创建页**

单页三步，用 `step = ref(1)` 控制，页头左侧有「返回视频列表」（`router.push('/works?module=videos')`）。

- 第 1 步「选择剧本」：`listWorks()` 渲染成可选列表（标题 + 简介 + 章节数）；选中后 `step = 2` 并 `getWork(workId)` 取 `chapters`。
- 第 2 步「选择章节」：章节多选（`checkbox` 列表，显示 `第 N 章 · 章节标题 · 分镜 X 条`）。分镜数从 `getWork` 的章节数据拿不到时，额外调 `api.value.listWorkStoryboards(workId)` 并按 `chapterId` 分组计数；分镜接口失败时显示 `—`，不阻断创建。底部显示「已选 K 章，将生成 K 集」。至少选 1 章才能进入第 3 步。
- 第 3 步「确认生成」：表单字段 `视频名称`（默认取第 1 个所选章节的标题）、`简介`（可选）、封面（复用 `StartCreateDialog` 里的上传方式时以实际代码为准，一期可先不做封面上传，只保留只读占位「封面可在创建后设置」）。确认按钮「生成视频」→ `createVideo({ title, summary, workId, chapterIds })` → 成功后 `router.replace('/works/videos/' + data.video.videoId)`。
- 提交中禁用按钮并显示「生成中…」；失败用 `friendlyErrorMessage` 提示，停留在当前步。
- `meta.editor = true` 由路由配置负责，页面本身不再包一层布局。
- 空态：没有任何剧本时，显示「你还没有剧本，先去创作一部剧本再来生成视频。」并提供按钮跳 `/works/create`。

- [ ] **Step 2: 验证构建**

Run: `cd smart-script-web-user && npm run build`
Expected: 通过

- [ ] **Step 3: 关闭任务**

不 commit。

---

### Task 14: 详情页 `VideoDetail.vue`

**Files:**
- Create: `smart-script-web-user/src/views/works/videos/VideoDetail.vue`

**Interfaces:**
- Consumes: `getVideo`、`listVideoReviewRecords`、`listWorkStoryboards`、`listWorkCharacters`、`getWorkLedger`、`syncVideo`、`submitVideoReview`、`publishVideo`、`offlineVideo`、`updateVideo`；`videoStateOf`、`formatDuration`、`ledgerLines`、`characterAppearances`；`usePortal()` 的 `handleError`、`goWorksModule`。
- Produces: 路由 `/works/videos/:videoId`（Task 15 注册）。

- [ ] **Step 1: 写详情页**

布局：两栏，左侧主内容（页头 + 标签页），右侧信息栏（`video-info-rail`）。

**页头**：返回链接「视频」→ `/works?module=videos`；标题 `《{{ video.title }}》`；副标题 `{{ video.workTitle ? '关联剧本 · ' + video.workTitle : '未关联剧本' }} · {{ video.episodeCount }} 集 · 预计 {{ formatDuration(video.durationSeconds) }}`；右侧状态印章 + 操作按钮组，按状态渲染：

| status | 按钮 |
|---|---|
| `draft` / `revision` / `rejected` | 「同步分镜」「提交审核」 |
| `reviewing` | 只显示「审核中」提示，按钮禁用 |
| `approved` | 「发布」 |
| `published` | 「下架」 |
| `offline` | 「同步分镜」「重新发布」 |

操作成功后重新拉详情；失败用 `friendlyErrorMessage` 提示。`submitVideoReview` 前弹 `ElMessageBox.confirm('提交后审核期间不能修改分镜结构，确认提交？')`。

**标签页**（`role="tablist"`，四个）：

- `集数`：表格 集号 / 标题 / 来源章节 / 分镜数 / 预计时长 / 状态。来源章节用 `episodes[i].sourceChapterId` 到剧本章节列表里匹配标题，匹配不到显示「章节已删除」。
- `分镜`：按章节分组展示分镜正文（来自 `listWorkStoryboards(workId)`，字段 `chapterTitle`、`content`）。无 `workId` 或分镜为空 → 空态「关联剧本还没有分镜。」
- `人物信息`：`characterAppearances(characters, storyboards)` 的表格 姓名 / 角色 / 出场次数 / 简介；`characters` 为空 → 空态「还没有人物信息，可在剧本的人物设置中补充。」
- `资产`：两张卡。人物资产卡展示人物姓名与头像（有 `avatarUrl` 才渲染 `<img>`）；物品资产卡读 `getWorkLedger(workId)` 的 `items` 与 `props`，各自 `ledgerLines(...)` 渲染成「名称：说明」的列表。两段都为空 → 「台账里还没有物品信息，可到剧本的创作台账中补充。」

**右侧栏**三块：

1. 视频信息：编号、状态、集数、预计总时长、创建时间、更新时间、所属剧本（可点 → `router.push('/works/' + workId)`）。
2. 版本记录：`versions` 列表，`v{{ versionNo }}` + `note` + `createdAt`，最新版本标「当前」。
3. 关联资产：人物数量、物品条数、分镜条数，均为统计数字；点击跳对应标签页。

数据加载：`Promise.allSettled` 分别拉详情、分镜、人物、台账；详情失败走错误页（「视频不存在或无权访问」+ 返回按钮）；其余失败只让对应标签页显示空态，不阻断整页。`workId` 为空时跳过分镜/人物/台账三类请求。

- [ ] **Step 2: 验证构建**

Run: `cd smart-script-web-user && npm run build`
Expected: 通过

- [ ] **Step 3: 关闭任务**

不 commit。

---

### Task 15: 路由、目录高亮与登录跳转放行

**Files:**
- Modify: `smart-script-web-user/src/router.js`
- Modify: `smart-script-web-user/src/layout/index.vue`
- Modify: `smart-script-web-user/src/auth.js`（`safeRedirect` 白名单）
- Test: `smart-script-web-user/tests/video.test.js`（追加路由回归断言，或新建 `tests/video-routes.test.js`）

**Interfaces:**
- Consumes: Task 12–14 的三个页面组件。
- Produces: 路由表多两条 `/works` 子路由；`activeModule` 能识别 `/works/videos`。

- [ ] **Step 1: 写失败测试**

路由配置是纯数据，可直接 import 断言：

```js
import { router } from '../src/router.js'   // 若未导出，改 import routes 或断言 path 顺序

test('视频详情路由在作品详情路由之前', () => {
  const paths = router.getRoutes().map(r => r.path)
  const videoIndex = paths.indexOf('/works/videos/:videoId(\\d+)')
  const workIndex = paths.indexOf('/works/:id(\\d+)')
  assert.ok(videoIndex >= 0 && videoIndex < workIndex)
})
test('视频新建路由存在且为编辑态', () => {
  const route = router.getRoutes().find(r => r.path === '/works/videos/create')
  assert.equal(route.meta.editor, true)
})
```

若 `router.js` 未导出 `router`，测试改为 import 其导出的路由数组；如两者都未导出，则只断言 `auth.js` 的 `safeRedirect`（见 Step 4），并在 Step 5 用浏览器手动确认路由。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd smart-script-web-user && node --test tests/video-routes.test.js`
Expected: FAIL（路由不存在）

- [ ] **Step 3: 注册路由**

在 `workChildren` 中，`create` 系列之后、`{ path: ':id(\\d+)' }` **之前**插入：

```js
{ path: 'videos/create', component: () => import('./views/works/videos/VideoCreate.vue'), meta: { editor: true } },
{ path: 'videos/:videoId(\\d+)', component: () => import('./views/works/videos/VideoDetail.vue') },
```

（现有子路由都用静态 `import` 还是懒加载，按 `router.js` 现状统一；不要混用。）

- [ ] **Step 4: 修目录高亮与登录跳转**

`layout/index.vue`：

```js
const activeModule = computed(() => {
  if (route.path.startsWith('/works/videos')) return 'videos'
  if (route.params.id) return 'scripts'
  const module = String(route.query.module || 'scripts')
  return ['scripts', 'videos', 'copyright', 'finance', 'orders', 'inbox'].includes(module) ? module : 'scripts'
})
```

`auth.js` 的 `safeRedirect`：白名单数组加 `'/works/videos/create'`，正则列表加 `/^\/works\/videos\/[1-9]\d*$/`。不要放宽 `/^\/works\/[1-9]\d*$/`。

- [ ] **Step 5: 运行全量校验**

Run: `cd smart-script-web-user && npm run gate`
Expected: `npm test` 全绿 + `vite build` 成功

- [ ] **Step 6: 关闭任务**

不 commit。

---

## 手工验收（三端串联）

1. 启动后端（8080）、创作者端（3001）、PC 端（3000）。
2. 创作者端 `/works?module=videos`：统计为 0，空态文案正确，目录高亮在「视频」。
3. 「新建视频」→ 选剧本 → 选 2 个章节 → 生成 → 自动进入详情，集数为 2、集号 1/2、版本记录有 v1「按分镜生成」。
4. 详情「提交审核」→ 状态变「审核中」，按钮变为禁用提示。
5. PC 端审核工作台切到「视频审核」：列表行有视频名称、关联剧本、集数；打开详情能看到集列表与分镜摘要；点「通过」。
6. 创作者端刷新：状态「审核通过」→ 点「发布」→「已发布」→「下架」→「已下架」。
7. 在剧本里删除一个被引用的章节 → 视频详情点「同步分镜」→ 对应集消失、集号重排、版本记录多一条「分镜同步」。
8. 用另一个账号直接请求 `/api/v1/content/videos/{id}` → 404。

## Self-Review

**Spec coverage**
- 独立聚合三张表 → Task 1；状态机全套 → Task 3/4/5；创建校验与 v1 快照 → Task 3；同步与「删除章节的集移除」→ Task 4；提交审核与 `target_type='video'` → Task 5；接口表 11 条 → Task 6；`ReviewTargetHandler` + 内容模块实现 → Task 7/8；PC 第三页签 + 内容分支 + 列表 JOIN → Task 9/10；创作者四个页面 + 工具函数 → Task 12/13/14；路由/目录/登录放行 → Task 15；「明确不做」清单未引入任何上传/播放/转码代码。
- §7.3 数据来源：分镜→`listWorkStoryboards`，人物→`listWorkCharacters`，物品→`getWorkLedger` 的 `items`/`props`，人物出场→`characterAppearances`。全部覆盖。

**Step scan**：每个 Step 都可直接落笔；没有「处理边界情况」这类空指示。Task 1/2 无 DB 可测，用编译 + 既有测试做验收，属已知取舍。

**Type consistency**：`AppWorkVideoServiceImpl` 的 7 参构造器在 Task 3/4/5/6/8 中一致；`selectByTarget` / `countPendingByTarget` 在 Task 5 定义、Task 9 的 `ReviewRecord` 字段名（`linkedWorkTitle` / `episodeCount`）与 PC 列 `prop` 一致；`videoStates` 的 key 与后端 `status` 取值一致。

**Review Focus**：5 条均已落到具体测试（Task 3 越权 404、Task 5 重复提交、Task 4 章节删除重排、Task 9 + Task 10 目标串台、Task 11 空台账不伪造）。

**Proportion**：计划长度与 241 行设计文档相称，未逐行转录实现。
