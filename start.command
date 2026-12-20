#!/bin/zsh
# Локальный запуск ландшафта одним действием: двойной клик в Finder
# или ./start.command в терминале.
#
# Поднимает статический сервер и открывает ландшафт в браузере.
# Остановить сервер: Ctrl+C в этом окне.
cd "$(dirname "$0")"

URL="http://127.0.0.1:8123/"

if lsof -i :8123 >/dev/null 2>&1; then
    echo "Сервер уже запущен — открываю $URL"
    open "$URL"
    exit 0
fi

( sleep 1 && open "$URL" ) &
exec python3 -m http.server 8123 --bind 127.0.0.1 --directory app
