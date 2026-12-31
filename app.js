(() => {
    "use strict";

    const WORKER = "https://tube.melloantoniocarlos506.workers.dev";
    const WORKER_HOST = new URL(WORKER).hostname.toLowerCase();

    const input = document.getElementById("fantasy");
    const result = document.getElementById("result");
    const button = document.getElementById("test");

    function makeWorkerUrl(value) {
        const raw = String(value || "").trim();

        if (!raw) {
            throw new Error("Informe o link fantasia.");
        }

        if (/^https?:\\/\\//i.test(raw)) {
            const source = new URL(raw);

            if (source.hostname.toLowerCase() === WORKER_HOST) {
                return source.href;
            }

            return WORKER + source.pathname + source.search + source.hash;
        }

        const path = raw.startsWith("/") ? raw : "/" + raw;
        return WORKER + path;
    }

    function openThroughWorker() {
        try {
            const url = makeWorkerUrl(input.value);

            result.textContent = "Conectando ao servidor de reprodução...";
            result.className = "result success";

            // Navegação na aba atual: não usa window.open nem depende de pop-ups/F5.
            window.location.assign(url);

        } catch (error) {
            result.textContent = error.message || "Não foi possível preparar o endereço.";
            result.className = "result error";
        }
    }

    button.addEventListener("click", openThroughWorker);

    input.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            openThroughWorker();
        }
    });
})();
