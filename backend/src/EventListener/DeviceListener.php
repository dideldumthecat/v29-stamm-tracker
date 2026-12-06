<?php

namespace App\EventListener;

use App\Device\DeviceRegistry;
use Psr\Log\LoggerInterface;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\TerminateEvent;

/** Notes the device behind every app request after the response; a failure is logged and never reaches the request. */
#[AsEventListener]
final class DeviceListener
{
    public function __construct(private readonly DeviceRegistry $devices, private readonly LoggerInterface $logger)
    {
    }

    public function __invoke(TerminateEvent $event): void
    {
        try {
            $this->devices->record($event->getRequest(), $event->getResponse());
        } catch (\Throwable $exception) {
            $this->logger->error('Could not record the device: '.$exception->getMessage(), ['exception' => $exception]);
        }
    }
}
