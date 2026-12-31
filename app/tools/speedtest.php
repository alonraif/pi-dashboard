<?php
// Runs in the Speedtest Tracker container. Sets the password of the first user, or starts a speed test.
chdir('/app/www');
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if ($password = getenv('V_PASSWORD')) {
    $user = App\Models\User::orderBy('id')->firstOrFail();
    $user->password = Illuminate\Support\Facades\Hash::make($password);
    $user->save();
    echo "The password is saved.\n";
} else {
    App\Actions\Ookla\RunSpeedtest::run(scheduled: true);
    echo "The test is in the queue.\n";
}
