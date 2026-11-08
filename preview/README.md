# Prévia do OttoBot no celular

Requer Node.js e Google Chrome. A dependência Playwright já está instalada localmente.

Na pasta `OttoBot/preview`, execute:

```sh
npm start
```

Abre uma janela separada do Chrome com a interface em 390 × 844 pixels e toque simulado. Feche a janela ou use Ctrl+C para encerrar. Execute novamente após editar o layout.

```sh
npm run check
```

Testa as cinco telas em larguras de 320, 390, 430 e 768 pixels, com robô conectado e desconectado. Verifica atalhos, busca nos ajustes, calibração, permissões e conversa com IA simulada. Nenhuma chave real é necessária; as chamadas externas são interceptadas. As capturas ficam em `screenshots/`.

A prévia usa os arquivos reais do app e mostra o robô desconectado. Bluetooth, notificações, áudio nativo e comunicação com o robô precisam ser validados no Android.

Para reinstalar as dependências em outro computador: `npm ci`.
