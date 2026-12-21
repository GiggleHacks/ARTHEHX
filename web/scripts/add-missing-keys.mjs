import { readFileSync, writeFileSync } from "node:fs";

// Pre-existing keys the dictionaries never caught up with. Added so the i18n check
// can gate the tree again.
const K = {
  "ArtHEHx - Autonomous Penetration Testing Console": [
    "ArtHEHx - Consola de pruebas de penetración autónoma",
    "ArtHEHx - Console de test d'intrusion autonome",
    "ArtHEHx - Konsol uji penetrasi otonom",
    "ArtHEHx - Console de teste de penetração autônomo",
    "ArtHEHx - Otonom sızma testi konsolu",
    "ArtHEHx - Bảng điều khiển kiểm thử xâm nhập tự động",
    "ArtHEHx - 自主渗透测试控制台",
    "ArtHEHx - 自主滲透測試主控台",
  ],
  "Every connection ARTEX makes leaves through this WireGuard tunnel: agent traffic, LLM calls and updates. Upload a config from your provider and test it before connecting.": [
    "Todas las conexiones que hace ARTEX salen por este túnel WireGuard: tráfico del agente, llamadas al LLM y actualizaciones. Sube una configuración de tu proveedor y pruébala antes de conectar.",
    "Chaque connexion d'ARTEX sort par ce tunnel WireGuard : trafic de l'agent, appels LLM et mises à jour. Importez une configuration de votre fournisseur et testez-la avant de connecter.",
    "Setiap koneksi ARTEX keluar lewat terowongan WireGuard ini: lalu lintas agen, panggilan LLM, dan pembaruan. Unggah konfigurasi dari penyedia Anda dan uji sebelum menghubungkan.",
    "Toda conexão do ARTEX sai por este túnel WireGuard: tráfego do agente, chamadas ao LLM e atualizações. Envie uma configuração do provedor e teste-a antes de conectar.",
    "ARTEX'ın kurduğu her bağlantı bu WireGuard tünelinden çıkar: ajan trafiği, LLM çağrıları ve güncellemeler. Sağlayıcınızdan bir yapılandırma yükleyin ve bağlanmadan önce test edin.",
    "Mọi kết nối của ARTEX đều đi qua đường hầm WireGuard này: lưu lượng tác nhân, lệnh gọi LLM và bản cập nhật. Hãy tải cấu hình từ nhà cung cấp và thử trước khi kết nối.",
    "ARTEX 的每个连接都经过这条 WireGuard 隧道：代理流量、LLM 调用和更新。请上传服务商配置，并在连接前测试。",
    "ARTEX 的每個連線都經過這條 WireGuard 通道：代理流量、LLM 呼叫和更新。請上傳服務商設定，並在連線前測試。",
  ],
  "Kill switch: with the tunnel up, anything that would bypass it is dropped, so a dropped VPN leaks nothing.": [
    "Kill switch: con el túnel activo se descarta todo lo que lo eludiría, así una VPN caída no filtra nada.",
    "Kill switch : tunnel actif, tout ce qui le contournerait est bloqué, donc une VPN tombée ne fuit rien.",
    "Kill switch: selama terowongan aktif, apa pun yang mencoba melewatinya dibuang, jadi VPN yang putus tidak membocorkan apa pun.",
    "Kill switch: com o túnel ativo, tudo que o contornaria é descartado, então uma VPN caída não vaza nada.",
    "Kill switch: tünel açıkken onu atlayacak her şey düşürülür, böylece düşen bir VPN hiçbir şey sızdırmaz.",
    "Kill switch: khi đường hầm bật, mọi thứ muốn vòng qua đều bị loại, nên VPN rớt không rò rỉ gì.",
    "断网开关：隧道开启时，任何试图绕过的连接都会被丢弃，因此 VPN 掉线也不会泄漏。",
    "斷網開關：通道開啟時，任何試圖繞過的連線都會被丟棄，因此 VPN 斷線也不會洩漏。",
  ],
  "On by default. When enabled, the report agent triggered on vulnerability creation reviews existing HTTP requests/responses and links the matching traffic before writing the report. <b>Reading packets and the extra tool calls increase token consumption.</b>": [
    "Activo por defecto. Cuando está activo, el agente de informes que se dispara al crear una vulnerabilidad revisa las peticiones y respuestas HTTP existentes y vincula el tráfico coincidente antes de escribir el informe. <b>Leer paquetes y las llamadas de herramienta extra aumentan el consumo de tokens.</b>",
    "Actif par défaut. Une fois activé, l'agent de rapport déclenché à la création d'une vulnérabilité examine les requêtes et réponses HTTP existantes et lie le trafic correspondant avant de rédiger le rapport. <b>La lecture des paquets et les appels d'outil supplémentaires augmentent la consommation de jetons.</b>",
    "Aktif secara bawaan. Saat aktif, agen laporan yang dipicu saat kerentanan dibuat meninjau permintaan/respons HTTP yang ada dan menautkan lalu lintas yang cocok sebelum menulis laporan. <b>Membaca paket dan panggilan alat tambahan menambah konsumsi token.</b>",
    "Ativo por padrão. Quando ativo, o agente de relatório acionado na criação da vulnerabilidade revisa as requisições e respostas HTTP existentes e vincula o tráfego correspondente antes de escrever o relatório. <b>Ler pacotes e as chamadas de ferramenta extras aumentam o consumo de tokens.</b>",
    "Varsayılan olarak açık. Açıkken, zafiyet oluşturulduğunda tetiklenen rapor ajanı mevcut HTTP isteklerini/yanıtlarını inceler ve raporu yazmadan önce eşleşen trafiği bağlar. <b>Paket okumak ve ekstra araç çağrıları token tüketimini artırır.</b>",
    "Bật theo mặc định. Khi bật, tác nhân báo cáo được kích hoạt khi tạo lỗ hổng sẽ xem lại các yêu cầu/phản hồi HTTP hiện có và liên kết lưu lượng khớp trước khi viết báo cáo. <b>Đọc gói tin và các lệnh gọi công cụ thêm sẽ tăng mức tiêu thụ token.</b>",
    "默认开启。开启后，创建漏洞时触发的报告代理会检查现有 HTTP 请求/响应，并在撰写报告前关联匹配的流量。<b>读取数据包和额外的工具调用会增加 token 消耗。</b>",
    "預設開啟。開啟後，建立漏洞時觸發的報告代理会檢查現有 HTTP 請求/回應，並在撰寫報告前關聯相符的流量。<b>讀取封包和額外的工具呼叫會增加 token 消耗。</b>",
  ],
  "On by default. When off no traffic is recorded: the agent does <b>not</b> receive proxy configuration or traffic tools, and the prompt contains <b>no</b> proxy-related content. Agents are rebuilt immediately after switching.": [
    "Activo por defecto. Si se apaga no se registra tráfico: el agente <b>no</b> recibe configuración de proxy ni herramientas de tráfico, y el prompt <b>no</b> contiene nada sobre el proxy. Los agentes se reconstruyen al instante tras el cambio.",
    "Actif par défaut. Désactivé, aucun trafic n'est enregistré : l'agent ne reçoit <b>ni</b> configuration de proxy <b>ni</b> outils de trafic, et le prompt ne contient <b>rien</b> sur le proxy. Les agents sont reconstruits immédiatement après le changement.",
    "Aktif secara bawaan. Saat dimatikan tidak ada lalu lintas yang direkam: agen <b>tidak</b> menerima konfigurasi proxy atau alat lalu lintas, dan prompt <b>tidak</b> berisi apa pun soal proxy. Agen dibangun ulang segera setelah pengubahan.",
    "Ativo por padrão. Desligado, nenhum tráfego é gravado: o agente <b>não</b> recebe configuração de proxy nem ferramentas de tráfego, e o prompt <b>não</b> contém nada sobre proxy. Os agentes são reconstruídos logo após a troca.",
    "Varsayılan olarak açık. Kapatıldığında trafik kaydedilmez: ajan proxy yapılandırması veya trafik araçları <b>almaz</b> ve istemde proxy ile ilgili <b>hiçbir</b> şey bulunmaz. Ajanlar değişiklikten hemen sonra yeniden oluşturulur.",
    "Bật theo mặc định. Khi tắt, không lưu lưu lượng: tác nhân <b>không</b> nhận cấu hình proxy hay công cụ lưu lượng, và prompt <b>không</b> chứa gì về proxy. Tác nhân được tạo lại ngay sau khi chuyển.",
    "默认开启。关闭后不记录流量：代理<b>不会</b>收到代理配置或流量工具，提示词中<b>没有</b>代理相关内容。切换后会立即重建代理。",
    "預設開啟。關閉後不記錄流量：代理<b>不會</b>收到代理設定或流量工具，提示詞中<b>沒有</b>代理相關內容。切換後會立即重建代理。",
  ],
};

const locales = ["es", "fr", "id", "pt-BR", "tr", "vi", "zh-CN", "zh-TW"];
for (let i = 0; i < locales.length; i++) {
  const file = `src/i18n/locales/${locales[i]}.json`;
  const dict = JSON.parse(readFileSync(file, "utf8"));
  let added = 0;
  for (const [key, values] of Object.entries(K)) {
    if (Object.hasOwn(dict, key)) continue;
    dict[key] = values[i];
    added++;
  }
  writeFileSync(file, `${JSON.stringify(dict, null, 2)}\n`);
  console.log(`${locales[i]}: +${added}`);
}
