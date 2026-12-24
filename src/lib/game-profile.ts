import { sha256 } from "./e2ee-crypto";
import type { GameType } from "@shared/schema";

// Server-held game profile offsets and target identifiers (never stored in client APK).
const FREE_FIRE_PROFILE_11351 = {
  versionTag: 11351,
  u64Fields: [
    0xA447E28n, // facade_got_rva
    0x08n, // facade_cur_match_game
    0x114n, // facade_game_mode
    0x128n, // facade_group_mode
    0x90n, // match_game_obj
    0xE0n, // match_game_cam_mgr
    0x20n, // cam_mgr_game_cam
    0x28n, // cam_mgr_aux_cam
    0x30n, // cam_ctrl_target_cam
    0xD8n, // match_local_player
    0x128n, // match_player_dict
    0x28n, // entity_recycle
    0x58n, // entity_cached_tf
    0x70n, // entity_pri_pool
    0x7Cn, // entity_is_dead
    0x10n, // pri_pool_datas
    0x18n, // pri_pool_max_count
    0x18n, // pri_entry_val_or_ptr
    0x488n, // player_id_team_byte
    0x4ACn, // player_team_mode_id
    0x4E0n, // player_alt_nick
    0x510n, // player_orig_nick
    0x518n, // player_is_client_bot
    0x680n, // player_ext_weapon
    0x710n, // player_follow_cam
    0x718n, // player_head_node
    0x720n, // player_head_tf_node
    0x10n, // transform_node_tf
    0x780n, // player_sub_transform
    0x7B8n, // player_head_collider
    0x7C0n, // player_weapon_mgr
    0xA0n, // weapon_mgr_main_weapon
    0xA8n, // weapon_mgr_aux_weapon
    0x160n, // weapon_mgr_is_aux
    0xF20n, // player_last_aim_info
    0xF28n, // player_last_aux_aim_info
    0xF30n, // player_last_aim_adjusted
    0x13D0n, // player_is_knocked_bleed
    0x2180n, // player_dieing_comp
    0x18n, // dieing_move_state
    0x20n, // dieing_pose_comp
    0x10n, // dieing_pose_state
    0x60n, // weapon_owner
    0x80n, // weapon_aim_ctrl
    0x18n, // ctrl_spread
    0x28n, // ctrl_hit_record
    0x18n, // hit_game_object
    0x20n, // hit_collider
    0x28n, // hit_point
    0x34n, // hit_normal
    0x40n, // hit_direction
    0x4Cn, // hit_origin
    0x5Cn, // hit_distance
    0x64n, // hit_part
  ],
  u32ProfileFields: [
    18, // slot_match_late_update
    0, // pri_idx_cur_hp
    1, // pri_idx_max_hp
    0x22, // pri_idx_team
    18, // slot_weapon_fire
    223, // slot_weapon_hit_send
  ],
  il2cppOff: [
    0x10, // kClassName
    0x18, // kClassNamespace
    0x58, // kClassParent
    0xB8, // kClassStaticFields
    0x12A, // kClassVtableCount
    0x138, // kClassVtable
    0x00, // kMethodPtrInSlot
    0x08, // kMethodInfoInSlot
    0x18, // kMethodName
    0x52, // kMethodParamCount
    0x18, // kArrayLength
    0x20, // kArrayData
    0x18, // kDictEntries
    0x20, // kDictCount
    0x28, // kDictEntryStride
    0x20, // kDictEntryValue
    0x10, // kStringLength
    0x14, // kStringChars
  ],
  unityOff: [
    0x10, // kObjCachedPtr
    0x30, // kCompGameObject
    0x30, // kGoComponentsPtr
    0x40, // kGoComponentsCount
    0x88, // kNativeBoxCenter
    0x8C, // kNativeSphereCenter
    0x94, // kNativeCapsuleCenter
    0x80, // kNativeCamView
    0xC0, // kNativeCamProj
    0x100, // kNativeCamWorldToClip
    0x42C, // kNativeCamViewportNorm
    0x38, // kNativeTfHier
    0x40, // kNativeTfIndex
    0x18, // kTfHierMatrices
    0x20, // kTfHierParents
    0x30, // kTfMatrixStride
  ],
  strings: [
    "com.garena.game.ffi", // 0: target_pkg
    "libil2cpp.so", // 1: il2cpp_soname
    "GameFacade", // 2: cls_facade_name
    "COW", // 3: cls_facade_ns
    "Player", // 4: cls_player_name
    "COW.GamePlay", // 5: cls_player_ns
    "OnLateUpdate", // 6: m_late_update
    "AILMANIELEA", // 7: m_weapon_fire
    "GDKCKHPFAIJ", // 8: m_hit_send
    "ReplicationDataPoolUnsafe", // 9: cls_unsafe_pool_name
    "GCommon", // 10: cls_unsafe_pool_ns
    "Collider", // 11: cls_collider_name
    "UnityEngine", // 12: cls_collider_ns
    "SphereCollider", // 13: cls_sphere_col
    "CapsuleCollider", // 14: cls_capsule_col
    "BoxCollider", // 15: cls_box_col
    "GameObject", // 16: cls_game_object
  ],
  // Extended aim-rotation & PRI state offsets ("AIM2" trailer)
  aimExtFields: {
    playerAimRot: 0x68Cn,
    playerAuxAimRot: 0x6A8n,
    playerIsAuxAiming: 0x6C8n,
    playerMainCamTf: 0x460n,
    priIdxIsSighting: 0x0C,
    priIdxIsFiring: 0x15,
  },
} as const;

const EVO_REBORN_PROFILE_10001 = {
  versionTag: 10001,
  u32Fields: [
    393216, // max_pak_bytes
    262144, // max_feed_bytes
    2, // feed_stale_sec
    2, // heartbeat_interval_sec
    128, // max_players
    48, // max_boxes
    48, // max_zombies
    32, // max_tcs
  ],
  strings: [
    "com.ylhy.evoos.and", // 0: target_pkg
    "files/Res/Paks/zz_EVO_PlayerFeed_7_P.pak", // 1: pak_rel_path
    "files/Res/Config", // 2: config_rel_dir
    "zz_EVO_PlayerFeed_7_P.pak.cx", // 3: pak_asset_name
    "EVO_FEED_V7", // 4: feed_header
    "EVO_V7_", // 5: token_prefix
    "evo_overlay_v7_", // 6: file_prefix
    "zz_EVO_PlayerFeed_7_P.pak", // 7: pak_name
  ],
} as const;

function buildEvoProfileBlob(): {
  blob: Buffer;
  sha256Hex: string;
  targetPkg: string;
} {
  const p = EVO_REBORN_PROFILE_10001;
  const parts: Buffer[] = [];

  // Header: magic ("CXEP" LE = 0x50455843), version = 1, versionTag = 10001
  const hdr = Buffer.alloc(12);
  hdr.writeUInt32LE(0x50455843, 0);
  hdr.writeUInt32LE(1, 4);
  hdr.writeUInt32LE(p.versionTag, 8);
  parts.push(hdr);

  const u32Buf = Buffer.alloc(p.u32Fields.length * 4);
  p.u32Fields.forEach((v, idx) => u32Buf.writeUInt32LE(v >>> 0, idx * 4));
  parts.push(u32Buf);

  const strCount = Buffer.alloc(2);
  strCount.writeUInt16LE(p.strings.length, 0);
  parts.push(strCount);

  for (const s of p.strings) {
    const sb = Buffer.from(s, "utf8");
    const lb = Buffer.alloc(2);
    lb.writeUInt16LE(sb.length, 0);
    parts.push(lb, sb);
  }

  const blob = Buffer.concat(parts);
  return {
    blob,
    sha256Hex: sha256(blob).toString("hex"),
    targetPkg: p.strings[0],
  };
}

export function buildProfileBlob(game: GameType): {
  blob: Buffer;
  sha256Hex: string;
  targetPkg: string;
} {
  if (game === "EVO_REBORN") {
    return buildEvoProfileBlob();
  }
  if (game !== "FREE_FIRE") {
    throw new Error("Unsupported game profile");
  }

  const p = FREE_FIRE_PROFILE_11351;
  const parts: Buffer[] = [];

  // Header: magic ("CXFP" LE = 0x50465843), version = 1, versionTag = 11351
  const hdr = Buffer.alloc(12);
  hdr.writeUInt32LE(0x50465843, 0);
  hdr.writeUInt32LE(1, 4);
  hdr.writeUInt32LE(p.versionTag, 8);
  parts.push(hdr);

  // 54 uint64 LE fields
  const u64Buf = Buffer.alloc(p.u64Fields.length * 8);
  p.u64Fields.forEach((v, idx) => u64Buf.writeBigUInt64LE(v, idx * 8));
  parts.push(u64Buf);

  // u32 fields: 6 profile u32 + 18 il2cppOff + 16 unityOff = 40 uint32 LE
  const allU32 = [...p.u32ProfileFields, ...p.il2cppOff, ...p.unityOff];
  const u32Buf = Buffer.alloc(allU32.length * 4);
  allU32.forEach((v, idx) => u32Buf.writeUInt32LE(v >>> 0, idx * 4));
  parts.push(u32Buf);

  // String count + length-prefixed UTF-8 strings
  const strCount = Buffer.alloc(2);
  strCount.writeUInt16LE(p.strings.length, 0);
  parts.push(strCount);

  for (const s of p.strings) {
    const sb = Buffer.from(s, "utf8");
    const lb = Buffer.alloc(2);
    lb.writeUInt16LE(sb.length, 0);
    parts.push(lb, sb);
  }

  // Optional "AIM2" extension trailer (44 bytes)
  const extBuf = Buffer.alloc(44);
  extBuf.writeUInt32LE(0x324D4941, 0); // "AIM2" LE
  extBuf.writeBigUInt64LE(p.aimExtFields.playerAimRot, 4);
  extBuf.writeBigUInt64LE(p.aimExtFields.playerAuxAimRot, 12);
  extBuf.writeBigUInt64LE(p.aimExtFields.playerIsAuxAiming, 20);
  extBuf.writeBigUInt64LE(p.aimExtFields.playerMainCamTf, 28);
  extBuf.writeUInt32LE(p.aimExtFields.priIdxIsSighting >>> 0, 36);
  extBuf.writeUInt32LE(p.aimExtFields.priIdxIsFiring >>> 0, 40);
  parts.push(extBuf);

  const blob = Buffer.concat(parts);
  return {
    blob,
    sha256Hex: sha256(blob).toString("hex"),
    targetPkg: p.strings[0],
  };
}
