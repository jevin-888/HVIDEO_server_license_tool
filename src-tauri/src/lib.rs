mod player_license;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use ed25519_dalek::{Signer, SigningKey};
use player_license::PlayerLicense;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use uuid::Uuid;

const PRODUCT: &str = "hvideo-server";
const PRIVATE_KEY_BASE64: &str = "sunTxk0MBeSUvcN63/jwL94wvoehKzVmfP4P8o+J/S8=";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct VenueLicenseInfo {
    name: String,
    contact: String,
    phone: String,
    address: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct CloudUpdateLicense {
    enabled: bool,
    expires_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ServerLicensePayload {
    version: u32,
    product: String,
    license_id: String,
    machine_code: String,
    issued_at: i64,
    expires_at: i64,
    venue: VenueLicenseInfo,
    terminal_limit: u32,
    license: PlayerLicense,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cloud_update: Option<CloudUpdateLicense>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GenerateServerLicenseInput {
    machine_code: String,
    issued_at: i64,
    expires_at: i64,
    venue_name: String,
    contact: String,
    phone: String,
    address: String,
    terminal_limit: u32,
    license: PlayerLicense,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cloud_update: Option<CloudUpdateLicense>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct GenerateServerLicenseResult {
    content: String,
    license_id: String,
    file_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ServerLicenseRecord {
    license_id: String,
    machine_code: String,
    issued_at: i64,
    expires_at: i64,
    venue_name: String,
    contact: String,
    phone: String,
    address: String,
    terminal_limit: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    license: Option<PlayerLicense>,
    file_path: String,
    archived_at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cloud_update: Option<CloudUpdateLicense>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ArchiveServerLicenseInput {
    license_id: String,
    machine_code: String,
    issued_at: i64,
    expires_at: i64,
    venue_name: String,
    contact: String,
    phone: String,
    address: String,
    terminal_limit: u32,
    license: PlayerLicense,
    file_path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cloud_update: Option<CloudUpdateLicense>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ServerLicenseRecordStore {
    version: u32,
    records: Vec<ServerLicenseRecord>,
}

impl Default for ServerLicenseRecordStore {
    fn default() -> Self {
        Self {
            version: 1,
            records: Vec::new(),
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SignedServerLicense {
    #[serde(flatten)]
    payload: ServerLicensePayload,
    signature: String,
}

#[tauri::command]
fn generate_server_license(
    input: GenerateServerLicenseInput,
) -> Result<GenerateServerLicenseResult, String> {
    validate_input(&input)?;
    let payload = ServerLicensePayload {
        version: 2,
        product: PRODUCT.to_string(),
        license_id: Uuid::new_v4().to_string(),
        machine_code: normalize_machine_code(&input.machine_code),
        issued_at: input.issued_at,
        expires_at: input.expires_at,
        venue: VenueLicenseInfo {
            name: input.venue_name.trim().to_string(),
            contact: input.contact.trim().to_string(),
            phone: input.phone.trim().to_string(),
            address: input.address.trim().to_string(),
        },
        terminal_limit: input.terminal_limit,
        license: input.license.clone(),
        cloud_update: input.cloud_update.clone(),
    };
    let canonical =
        canonical_json_string(&serde_json::to_value(&payload).map_err(|error| error.to_string())?);
    let signature = BASE64.encode(signing_key()?.sign(canonical.as_bytes()).to_bytes());
    let signed = SignedServerLicense {
        payload: payload.clone(),
        signature,
    };
    let content = BASE64.encode(serde_json::to_vec(&signed).map_err(|error| error.to_string())?);
    Ok(GenerateServerLicenseResult {
        content,
        license_id: payload.license_id,
        file_name: "server.lic".to_string(),
    })
}

#[tauri::command]
fn archive_server_license(
    app: tauri::AppHandle,
    input: ArchiveServerLicenseInput,
) -> Result<ServerLicenseRecord, String> {
    let record = build_server_license_record(input)?;
    save_server_license_record(&archive_store_path(&app)?, record)
}

#[tauri::command]
fn list_server_license_records(app: tauri::AppHandle) -> Result<Vec<ServerLicenseRecord>, String> {
    let mut records = read_server_license_records(&archive_store_path(&app)?)?.records;
    records.sort_by(|left, right| right.archived_at.cmp(&left.archived_at));
    Ok(records)
}

fn archive_store_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path_resolver()
        .app_data_dir()
        .map(|directory| directory.join("server-license-records.json"))
        .ok_or_else(|| "无法确定授权档案保存目录".to_string())
}

fn build_server_license_record(
    input: ArchiveServerLicenseInput,
) -> Result<ServerLicenseRecord, String> {
    let validation_input = GenerateServerLicenseInput {
        machine_code: input.machine_code.clone(),
        issued_at: input.issued_at,
        expires_at: input.expires_at,
        venue_name: input.venue_name.clone(),
        contact: input.contact.clone(),
        phone: input.phone.clone(),
        address: input.address.clone(),
        terminal_limit: input.terminal_limit,
        license: input.license.clone(),
        cloud_update: input.cloud_update.clone(),
    };
    validate_input(&validation_input)?;
    if Uuid::parse_str(input.license_id.trim()).is_err() {
        return Err("授权编号格式不正确".to_string());
    }
    if input.file_path.trim().is_empty() {
        return Err("授权文件路径不能为空".to_string());
    }
    Ok(ServerLicenseRecord {
        license_id: input.license_id.trim().to_string(),
        machine_code: normalize_machine_code(&input.machine_code),
        issued_at: input.issued_at,
        expires_at: input.expires_at,
        venue_name: input.venue_name.trim().to_string(),
        contact: input.contact.trim().to_string(),
        phone: input.phone.trim().to_string(),
        address: input.address.trim().to_string(),
        terminal_limit: input.terminal_limit,
        license: Some(input.license.clone()),
        cloud_update: input.cloud_update.clone(),
        file_path: input.file_path.trim().to_string(),
        archived_at: current_timestamp()?,
    })
}

fn current_timestamp() -> Result<i64, String> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .map_err(|_| "系统时间异常".to_string())
}

fn read_server_license_records(path: &Path) -> Result<ServerLicenseRecordStore, String> {
    if !path.exists() {
        return Ok(ServerLicenseRecordStore::default());
    }
    let content = fs::read(path).map_err(|error| format!("读取授权档案失败：{error}"))?;
    serde_json::from_slice(&content).map_err(|error| format!("解析授权档案失败：{error}"))
}

fn save_server_license_record(
    path: &Path,
    record: ServerLicenseRecord,
) -> Result<ServerLicenseRecord, String> {
    let mut store = read_server_license_records(path)?;
    if let Some(existing) = store
        .records
        .iter_mut()
        .find(|item| item.license_id == record.license_id)
    {
        *existing = record.clone();
    } else {
        store.records.push(record.clone());
    }
    store
        .records
        .sort_by(|left, right| right.archived_at.cmp(&left.archived_at));
    if let Some(directory) = path.parent() {
        fs::create_dir_all(directory).map_err(|error| format!("创建授权档案目录失败：{error}"))?;
    }
    let temporary_path = path.with_extension("json.tmp");
    let content = serde_json::to_vec_pretty(&store)
        .map_err(|error| format!("序列化授权档案失败：{error}"))?;
    fs::write(&temporary_path, content).map_err(|error| format!("写入授权档案失败：{error}"))?;
    if path.exists() {
        fs::remove_file(path).map_err(|error| format!("更新授权档案失败：{error}"))?;
    }
    fs::rename(&temporary_path, path).map_err(|error| format!("提交授权档案失败：{error}"))?;
    Ok(record)
}

fn validate_input(input: &GenerateServerLicenseInput) -> Result<(), String> {
    input.license.validate()?;
    if let Some(cloud) = &input.cloud_update {
        if !cloud.enabled || cloud.expires_at <= input.issued_at {
            return Err("云端更新到期日期必须晚于签发时间；未授权时请取消勾选".into());
        }
        if input.expires_at - input.issued_at < 10 * 365 * 24 * 60 * 60 && cloud.expires_at > input.expires_at {
            return Err("云端更新到期日期不能超过服务器授权到期日期".into());
        }
    }
    let machine_code = normalize_machine_code(&input.machine_code);
    if machine_code.len() != 39
        || machine_code.split('-').count() != 8
        || !machine_code
            .chars()
            .all(|ch| ch == '-' || ch.is_ascii_hexdigit())
    {
        return Err("机器码格式不正确，请从服务器管理页面完整复制".to_string());
    }
    if input.venue_name.trim().is_empty() {
        return Err("请填写场所名称".to_string());
    }
    if input.contact.trim().is_empty() {
        return Err("请填写联系人".to_string());
    }
    if input.phone.trim().is_empty() {
        return Err("请填写联系电话".to_string());
    }
    if input.address.trim().is_empty() {
        return Err("请填写场所地址".to_string());
    }
    if input.terminal_limit == 0 || input.terminal_limit > 100_000 {
        return Err("终端点数必须在 1 到 100000 之间".to_string());
    }
    if input.expires_at <= input.issued_at {
        return Err("授权到期时间必须晚于开始时间".to_string());
    }
    Ok(())
}

fn normalize_machine_code(value: &str) -> String {
    value.trim().to_ascii_uppercase()
}

fn signing_key() -> Result<SigningKey, String> {
    let bytes = BASE64
        .decode(PRIVATE_KEY_BASE64)
        .map_err(|_| "内置签名私钥格式错误".to_string())?;
    let bytes: [u8; 32] = bytes
        .try_into()
        .map_err(|_| "内置签名私钥长度错误".to_string())?;
    Ok(SigningKey::from_bytes(&bytes))
}

fn canonical_json_string(value: &Value) -> String {
    match value {
        Value::Object(map) => {
            let sorted: BTreeMap<_, _> = map.iter().collect();
            let parts = sorted
                .iter()
                .map(|(key, value)| {
                    format!(
                        "{}:{}",
                        serde_json::to_string(key).expect("serialize key"),
                        canonical_json_string(value)
                    )
                })
                .collect::<Vec<_>>();
            format!("{{{}}}", parts.join(","))
        }
        Value::Array(values) => format!(
            "[{}]",
            values
                .iter()
                .map(canonical_json_string)
                .collect::<Vec<_>>()
                .join(",")
        ),
        _ => serde_json::to_string(value).expect("serialize json value"),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            generate_server_license,
            archive_server_license,
            list_server_license_records
        ])
        .run(tauri::generate_context!())
        .expect("启动服务器授权工具失败");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_player_license() -> PlayerLicense {
        PlayerLicense {
            modules: vec!["TV".into(), "fusion".into()],
            enabled_layers: vec![2, 10, 31],
            input_channel_count: 2,
            usage_mode: "rent".into(),
        }
    }

    fn valid_input() -> GenerateServerLicenseInput {
        GenerateServerLicenseInput {
            machine_code: "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-1111-2222".to_string(),
            issued_at: 1_700_000_000,
            expires_at: 1_800_000_000,
            venue_name: "测试场所".to_string(),
            contact: "张三".to_string(),
            phone: "13800000000".to_string(),
            address: "测试地址".to_string(),
            terminal_limit: 20,
            license: sample_player_license(),
            cloud_update: None,
        }
    }

    #[test]
    fn creates_server_license_with_exact_fields() {
        let result = generate_server_license(valid_input()).expect("generate license");
        let decoded = BASE64
            .decode(result.content)
            .expect("decode generated license");
        let signed: SignedServerLicense =
            serde_json::from_slice(&decoded).expect("parse generated license");
        assert_eq!(signed.payload.product, PRODUCT);
        assert_eq!(signed.payload.terminal_limit, 20);
        assert_eq!(signed.payload.venue.contact, "张三");
        assert_eq!(signed.payload.version, 2);
        assert_eq!(signed.payload.license, sample_player_license());
    }

    #[test]
    fn saves_and_lists_server_license_records() {
        let root =
            std::env::temp_dir().join(format!("hvideo-license-record-test-{}", Uuid::new_v4()));
        let path = root.join("records.json");
        let generated = generate_server_license(valid_input()).expect("generate license");
        let input = valid_input();
        let record = build_server_license_record(ArchiveServerLicenseInput {
            license_id: generated.license_id.clone(),
            machine_code: input.machine_code,
            issued_at: input.issued_at,
            expires_at: input.expires_at,
            venue_name: input.venue_name,
            contact: input.contact,
            phone: input.phone,
            address: input.address,
            terminal_limit: input.terminal_limit,
            license: input.license.clone(),
        cloud_update: input.cloud_update.clone(),
            file_path: "D:/license/server.lic".to_string(),
        })
        .expect("build record");
        save_server_license_record(&path, record).expect("save record");
        let store = read_server_license_records(&path).expect("read records");
        assert_eq!(store.records.len(), 1);
        assert_eq!(store.records[0].license_id, generated.license_id);
        assert_eq!(store.records[0].venue_name, "测试场所");
        assert_eq!(store.records[0].license, Some(sample_player_license()));
        fs::remove_dir_all(root).expect("cleanup test records");
    }

    #[test]
    fn updates_existing_record_without_duplication() {
        let root =
            std::env::temp_dir().join(format!("hvideo-license-record-test-{}", Uuid::new_v4()));
        let path = root.join("records.json");
        let generated = generate_server_license(valid_input()).expect("generate license");
        let make_record = |phone: &str| ServerLicenseRecord {
            license_id: generated.license_id.clone(),
            machine_code: "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-1111-2222".to_string(),
            issued_at: 1_700_000_000,
            expires_at: 1_800_000_000,
            venue_name: "测试场所".to_string(),
            contact: "张三".to_string(),
            phone: phone.to_string(),
            address: "测试地址".to_string(),
            terminal_limit: 20,
            license: Some(sample_player_license()),
            cloud_update: None,
            file_path: "D:/license/server.lic".to_string(),
            archived_at: 1_700_000_001,
        };
        save_server_license_record(&path, make_record("13800000000")).expect("save first");
        save_server_license_record(&path, make_record("13900000000")).expect("save update");
        let store = read_server_license_records(&path).expect("read records");
        assert_eq!(store.records.len(), 1);
        assert_eq!(store.records[0].phone, "13900000000");
        fs::remove_dir_all(root).expect("cleanup test records");
    }

    #[test]
    fn rejects_invalid_machine_code_and_terminal_limit() {
        let mut input = valid_input();
        input.machine_code = "BAD".to_string();
        assert!(generate_server_license(input).is_err());

        let mut input = valid_input();
        input.terminal_limit = 0;
        assert!(generate_server_license(input).is_err());
    }

    #[test]
    fn rejects_missing_unknown_or_duplicate_entitlements() {
        let mut input = valid_input();
        input.license.enabled_layers.clear();
        assert!(generate_server_license(input).is_err());
        let mut input = valid_input();
        input.license.enabled_layers.push(999);
        assert!(generate_server_license(input).is_err());
        let mut input = valid_input();
        input.license.enabled_layers.push(2);
        assert!(generate_server_license(input).is_err());
        let mut input = valid_input();
        input.license.modules.push("ktv".into());
        assert!(generate_server_license(input).is_err());
        let mut input = valid_input();
        input.license.modules.clear(); // Layers alone are a valid grant.
        assert!(generate_server_license(input).is_ok());
    }
    #[test]
    fn cloud_grant_is_signed_validated_and_can_export_contract_fixture() {
        let mut input = valid_input();
        input.cloud_update = Some(CloudUpdateLicense { enabled: true, expires_at: 1_710_000_000 });
        let generated = generate_server_license(input).unwrap();
        let value: Value = serde_json::from_slice(&BASE64.decode(&generated.content).unwrap()).unwrap();
        assert_eq!(value["cloudUpdate"]["expiresAt"], 1_710_000_000);
        let signed: SignedServerLicense = serde_json::from_value(value).unwrap();
        let signature = ed25519_dalek::Signature::from_slice(&BASE64.decode(&signed.signature).unwrap()).unwrap();
        signing_key().unwrap().verifying_key().verify_strict(
            canonical_json_string(&serde_json::to_value(&signed.payload).unwrap()).as_bytes(), &signature).unwrap();
        if let Ok(path) = std::env::var("HVIDEO_CONTRACT_FIXTURE_OUTPUT") { fs::write(path, generated.content).unwrap(); }
        for grant in [CloudUpdateLicense{enabled:true,expires_at:1_600_000_000}, CloudUpdateLicense{enabled:true,expires_at:1_900_000_000}, CloudUpdateLicense{enabled:false,expires_at:1_710_000_000}] {
            let mut input = valid_input(); input.cloud_update = Some(grant);
            assert!(generate_server_license(input).is_err());
        }
    }

    #[test]
    fn permanent_server_does_not_grant_permanent_cloud_updates() {
        let mut input = valid_input();
        input.expires_at = input.issued_at + 100 * 365 * 86400;
        input.cloud_update = Some(CloudUpdateLicense { enabled: true, expires_at: 1_710_000_000 });
        let result = generate_server_license(input).unwrap();
        let value: Value = serde_json::from_slice(&BASE64.decode(result.content).unwrap()).unwrap();
        assert_eq!(value["cloudUpdate"]["expiresAt"],1_710_000_000);
    }

    #[test]
    #[ignore = "Short-lived synthetic machine proof for deployment smoke tests only"]
    fn export_deployment_smoke_proof() {
        let path = std::env::var("HVIDEO_SMOKE_PROOF_OUTPUT").expect("explicit output required");
        let mut input = valid_input();
        input.issued_at = current_timestamp().unwrap();
        input.expires_at = input.issued_at + 1800;
        input.venue_name = "Synthetic deployment test".into();
        input.cloud_update = Some(CloudUpdateLicense { enabled:true, expires_at:input.expires_at });
        fs::write(path, generate_server_license(input).unwrap().content).unwrap();
    }

}
