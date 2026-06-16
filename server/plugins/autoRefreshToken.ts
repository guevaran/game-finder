import { useScheduler } from '#scheduler';
import { refreshIgdbToken } from '../utils/igdbAuth';

export default defineNitroPlugin(async () => {
	await refreshIgdbToken();
	startScheduler();
});

function startScheduler() {
	const scheduler = useScheduler();

	scheduler.run(async () => {
		await refreshIgdbToken();
	}).daily;
}
