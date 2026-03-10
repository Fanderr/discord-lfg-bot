const { Client, GatewayIntentBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');

// 初始化 Discord 客戶端，開啟所需的 Intents
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ]
});

// ⚠️ 請在這裡填入你的機器人 Token
const TOKEN = 'YOUR_TOKEN';

// 用來儲存進行中的揪團資料
const activeSessions = new Map();

client.on('ready', () => {
    console.log(`✅ 機器人已成功登入為 ${client.user.tag}!`);
    console.log('準備好揪團了！使用指令：!揪團 HH:mm 遊戲名稱');
});

client.on('messageCreate', async message => {
    // 忽略機器人自己的訊息
    if (message.author.bot) return;

    // 監聽 !!揪團 指令
    if (message.content.startsWith('!揪團')) {
        const args = message.content.split(' ').filter(Boolean).slice(1); // 取得參數並過濾多餘空白

        if (args.length < 2) {
            return message.reply('⚠️ 指令格式錯誤！\n請使用格式：`!揪團 [幾點] [遊戲名稱]`\n範例：`!揪團 20:30 瓦羅蘭`');
        }

        const timeStr = args[0];
        const gameName = args.slice(1).join(' '); // 支援遊戲名稱有空白的情況

        // 簡單解析時間 (格式為 HH:mm)
        const timeParts = timeStr.split(':');
        if (timeParts.length !== 2 || isNaN(timeParts[0]) || isNaN(timeParts[1])) {
            return message.reply('⚠️ 時間格式錯誤！請使用 HH:mm 格式，例如 `20:00` 或 `09:30`');
        }

        const now = new Date();
        const targetTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), parseInt(timeParts[0]), parseInt(timeParts[1]), 0);

        // 如果設定的時間比現在還早，代表是明天的揪團
        if (targetTime < now) {
            targetTime.setDate(targetTime.getDate() + 1);
        }

        const delay = targetTime.getTime() - now.getTime();

        // 防止設定過久的時間 (Discord 的 setTimeout 最大值為 2147483647 毫秒，大約 24.8 天)
        if (delay > 2147483647) {
            return message.reply('⚠️ 揪團時間設定得太久遠了！請盡量設定在 24 小時內。');
        }

        const host = message.author;
        const sessionId = message.id; // 用訊息 ID 當作揪團唯一識別碼

        // 紀錄這筆揪團資訊
        activeSessions.set(sessionId, {
            host: host,
            game: gameName,
            time: targetTime,
            participants: [host.id] // 發起人預設先加入
        });

        // 製作出精美的 Embed 訊息面板
        const embed = new EmbedBuilder()
            .setColor(0x00FF99)
            .setTitle(`🎮 揪團時刻：${gameName}`)
            .setDescription('快點擊下方按鈕加入揪團吧！')
            .addFields(
                { name: '👑 發起人', value: `<@${host.id}>`, inline: true },
                { name: '⏰ 集合時間', value: `<t:${Math.floor(targetTime.getTime() / 1000)}:t>`, inline: true }, // Discord 內建時間戳語法
                { name: '👥 目前人數', value: '1 人', inline: true },
                { name: '📜 參加名單', value: `> <@${host.id}>` }
            )
            .setTimestamp()
            .setFooter({ text: '時間到系統會自動 Tag 所有人！' });

        // 建立互動按鈕
        const joinButton = new ButtonBuilder()
            .setCustomId(`join_${sessionId}`)
            .setLabel('加入揪團')
            .setStyle(ButtonStyle.Success);

        const leaveButton = new ButtonBuilder()
            .setCustomId(`leave_${sessionId}`)
            .setLabel('退出揪團')
            .setStyle(ButtonStyle.Danger);

        const row = new ActionRowBuilder().addComponents(joinButton, leaveButton);

        // 發送揪團面板
        const replyMessage = await message.reply({ embeds: [embed], components: [row] });

        // 設定時間到的排程提醒
        setTimeout(async () => {
            const session = activeSessions.get(sessionId);
            if (session) {
                // 將所有參與者的 ID 轉為 Ping 標記
                const tags = session.participants.map(id => `<@${id}>`).join(' ');

                const readyEmbed = new EmbedBuilder()
                    .setColor(0xFF0000)
                    .setTitle(`🔔 揪團時間到啦！`)
                    .setDescription(`遊戲：**${session.game}**\n請以下成員上線集合：\n${tags}`);

                await replyMessage.reply({ content: tags, embeds: [readyEmbed] });

                // 提醒完畢即刪除紀錄
                activeSessions.delete(sessionId);

                // (可選) 讓按鈕失效
                const disabledRow = new ActionRowBuilder().addComponents(
                    ButtonBuilder.from(joinButton).setDisabled(true),
                    ButtonBuilder.from(leaveButton).setDisabled(true)
                );
                await replyMessage.edit({ components: [disabledRow] });
            }
        }, delay);
    } else if (message.content === '!查看揪團') {
        if (activeSessions.size === 0) {
            return message.reply('📝 目前沒有還沒開始的揪團喔！快使用 `!揪團 HH:mm 遊戲名稱` 來發起一個吧！');
        }

        const listEmbed = new EmbedBuilder()
            .setColor(0x00BFFF)
            .setTitle('📋 等待中的揪團列表')
            .setDescription('以下是目前還可以加入的揪團：')
            .setTimestamp();

        let index = 1;
        for (const [sessionId, session] of activeSessions.entries()) {
            listEmbed.addFields({
                name: `🔹 ${index}. ${session.game}`,
                value: `👑 發起人: <@${session.host.id}>\n⏰ 集合時間: <t:${Math.floor(session.time.getTime() / 1000)}:t>\n👥 目前人數: ${session.participants.length} 人\n🔗 [點此前往參加](https://discord.com/channels/${message.guildId}/${message.channelId}/${sessionId})`,
                inline: false
            });
            index++;
        }

        await message.reply({ embeds: [listEmbed] });
    }
});

client.on('interactionCreate', async interaction => {
    // 判斷是否為按鈕互動
    if (!interaction.isButton()) return;

    const [action, sessionId] = interaction.customId.split('_');
    const session = activeSessions.get(sessionId);

    // 如果找不到紀錄，代表揪團已結束或重啟伺服器遺失
    if (!session) {
        return interaction.reply({ content: '⚠️ 這個揪團已經結束或失效了。', ephemeral: true });
    }

    if (action === 'join') {
        if (!session.participants.includes(interaction.user.id)) {
            session.participants.push(interaction.user.id);
            await updateSessionMessage(interaction, session);
        } else {
            await interaction.reply({ content: '你已經在名單內囉！', ephemeral: true });
        }
    } else if (action === 'leave') {
        if (session.participants.includes(interaction.user.id)) {
            if (interaction.user.id === session.host.id) {
                return interaction.reply({ content: '你是發起人，不能自己退出喔！', ephemeral: true });
            }
            // 移除該使用者 ID
            session.participants = session.participants.filter(id => id !== interaction.user.id);
            await updateSessionMessage(interaction, session);
        } else {
            await interaction.reply({ content: '你本來就不在名單內阿！', ephemeral: true });
        }
    }
});

// 更新面板的函式
async function updateSessionMessage(interaction, session) {
    const embed = new EmbedBuilder()
        .setColor(0x00FF99)
        .setTitle(`🎮 揪團時刻：${session.game}`)
        .setDescription('快點擊下方按鈕加入揪團吧！')
        .addFields(
            { name: '👑 發起人', value: `<@${session.host.id}>`, inline: true },
            { name: '⏰ 集合時間', value: `<t:${Math.floor(session.time.getTime() / 1000)}:t>`, inline: true },
            { name: '👥 目前人數', value: `${session.participants.length} 人`, inline: true },
            { name: '📜 參加名單', value: session.participants.map(id => `> <@${id}>`).join('\n') }
        )
        .setTimestamp()
        .setFooter({ text: '時間到系統會自動 Tag 所有人！' });

    // 更新原本的訊息面板
    await interaction.update({ embeds: [embed] });
}

// 登入
client.login(TOKEN);
